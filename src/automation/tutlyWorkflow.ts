// Executes the end-to-end Playwright browser automation workflow for portal login, downloads, validation, Drive uploads, and reporting.
import fs from 'node:fs/promises';
import path from 'node:path';
import { Browser, BrowserContext, Locator, Page } from 'playwright';
import { VerificationEngine } from '../checks/engine.js';
import { GoogleDriveUploader } from '../integrations/googleDrive.js';
import { SpreadsheetReporter } from '../integrations/spreadsheetReporter.js';
import {
  LogEntry,
  SubmissionInput,
  SubmissionRecord,
  WorkflowProgress,
  WorkflowRunRequest,
  WorkflowRunState,
} from '../shared/types.js';
import { launchChromiumBrowser } from './browserFactory.js';
import { PORTAL_SELECTORS } from './portalSelectors.js';

export interface AssignmentSummary {
  index: number;
  assignmentId: string;
  title: string;
  evaluated: number;
  underReview: number;
  submissions: number;
}

export interface WorkflowCallbacks {
  onLog?: (entry: LogEntry) => void;
  onProgress?: (progress: WorkflowProgress) => void;
  onRecord?: (record: SubmissionRecord) => void;
}

function isXPath(selector: string): boolean {
  return selector.startsWith('/') || selector.startsWith('(');
}

async function resolveFirstVisible(
  page: Page,
  selectors: readonly string[],
  timeoutMs = 8000,
): Promise<Locator | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const raw of selectors) {
      const locator = isXPath(raw) ? page.locator(`xpath=${raw}`) : page.locator(raw);
      try {
        const count = await locator.count();
        if (count > 0 && (await locator.first().isVisible())) {
          return locator.first();
        }
      } catch {
        continue;
      }
    }
    await page.waitForTimeout(150);
  }
  return null;
}

export class TutlyWorkflowVerifier {
  private cancelled = false;
  private browser: Browser | null = null;

  cancel(): void {
    this.cancelled = true;
  }

  private assertNotCancelled(): void {
    if (this.cancelled) {
      throw new Error('Workflow run cancelled by operator');
    }
  }

  async run(
    runId: string,
    request: WorkflowRunRequest,
    callbacks: WorkflowCallbacks = {},
  ): Promise<WorkflowRunState> {
    const startedAtIso = new Date().toISOString();
    const state: WorkflowRunState = {
      runId,
      status: 'running',
      triggerSource: request.triggerSource,
      startedAtIso,
      completedAtIso: null,
      progress: {
        totalAssignments: 0,
        processedAssignments: 0,
        totalSubmissions: 0,
        processedSubmissions: 0,
        verifiedCount: 0,
        flaggedCount: 0,
        failedCount: 0,
        uploadedCount: 0,
      },
      logs: [],
      results: [],
      reportPaths: {},
    };

    const log = (level: LogEntry['level'], message: string) => {
      const entry: LogEntry = { timestampIso: new Date().toISOString(), level, message };
      state.logs.push(entry);
      callbacks.onLog?.(entry);
    };

    const emitProgress = () => {
      callbacks.onProgress?.({ ...state.progress });
    };

    const downloadDir = path.resolve(request.portal.downloadDir, runId);
    await fs.mkdir(downloadDir, { recursive: true });

    const engine = new VerificationEngine();
    const driveUploader = new GoogleDriveUploader(request.integrations.googleDrive);
    const spreadsheetReporter = new SpreadsheetReporter(request.integrations.spreadsheet);

    let context: BrowserContext | null = null;

    try {
      log('info', `Launching Chromium via Playwright (headless=${request.portal.headless})`);
      this.browser = await launchChromiumBrowser(request.portal.headless);
      context = await this.browser.newContext({ acceptDownloads: true });
      const page = await context.newPage();

      await this.login(page, request, log);
      this.assertNotCancelled();

      await this.navigateToAssignments(page, request.portal.baseUrl, log);
      this.assertNotCancelled();

      const assignments = await this.scanAssignments(page, request.portal.maxAssignments, log);
      state.progress.totalAssignments = assignments.length;
      emitProgress();

      for (const assignment of assignments) {
        this.assertNotCancelled();
        log(
          'info',
          `Inspecting "${assignment.title}" (${assignment.underReview} pending review, ${assignment.submissions} total)`,
        );

        const inputs = await this.collectAssignmentSubmissions(
          page,
          request,
          assignment,
          downloadDir,
          log,
        );

        state.progress.totalSubmissions += inputs.length;
        emitProgress();

        for (const input of inputs) {
          this.assertNotCancelled();
          const record = await engine.verifySubmission(input, request.rules);

          if (request.integrations.googleDrive.enabled && record.localFilePath) {
            try {
              const upload = await driveUploader.uploadSubmission(record);
              if (upload) {
                record.driveUpload = upload;
                state.progress.uploadedCount += 1;
              }
            } catch (uploadErr) {
              log(
                'warn',
                `Google Drive upload failed for ${record.rollNumber}: ${
                  uploadErr instanceof Error ? uploadErr.message : String(uploadErr)
                }`,
              );
            }
          }

          state.results.push(record);
          state.progress.processedSubmissions += 1;
          if (record.overallStatus === 'verified') state.progress.verifiedCount += 1;
          else if (record.overallStatus === 'flagged') state.progress.flaggedCount += 1;
          else state.progress.failedCount += 1;

          callbacks.onRecord?.(record);
          emitProgress();

          log(
            record.overallStatus === 'verified'
              ? 'success'
              : record.overallStatus === 'flagged'
                ? 'warn'
                : 'error',
            `[${record.rollNumber}] ${record.fileName ?? '(missing file)'} -> ${record.overallStatus.toUpperCase()}`,
          );
        }

        state.progress.processedAssignments += 1;
        emitProgress();
        await this.returnToAssignmentsList(page, request.portal.baseUrl);
      }

      await this.logout(page, log);

      state.completedAtIso = new Date().toISOString();
      if (request.integrations.spreadsheet.enabled) {
        const sheetOutput = await spreadsheetReporter.generateReport(state);
        state.reportPaths = { ...state.reportPaths, ...sheetOutput };
        if (sheetOutput.xlsxPath) log('success', `Generated Excel report: ${sheetOutput.xlsxPath}`);
        if (sheetOutput.csvPath) log('success', `Generated CSV report: ${sheetOutput.csvPath}`);
        if (sheetOutput.googleSheetsRange) {
          log('success', `Appended rows to Google Sheets (${sheetOutput.googleSheetsRange})`);
        }
      }

      state.status = 'completed';
      log(
        'success',
        `Workflow completed: ${state.progress.verifiedCount} verified, ${state.progress.flaggedCount} flagged, ${state.progress.failedCount} failed`,
      );
      return state;
    } catch (err) {
      state.completedAtIso = new Date().toISOString();
      state.status = this.cancelled ? 'cancelled' : 'failed';
      state.errorMessage = err instanceof Error ? err.message : String(err);
      log('error', `Workflow stopped (${state.status}): ${state.errorMessage}`);
      return state;
    } finally {
      await context?.close().catch(() => undefined);
      await this.browser?.close().catch(() => undefined);
      this.browser = null;
    }
  }

  private async login(
    page: Page,
    request: WorkflowRunRequest,
    log: (level: LogEntry['level'], msg: string) => void,
  ): Promise<void> {
    const baseUrl = request.portal.baseUrl.replace(/\/+$/, '');
    const email = request.portal.email.trim() || process.env.TUTLY_EMAIL?.trim() || '';
    const password = request.portal.password || process.env.TUTLY_PASSWORD || '';

    if (!email || !password) {
      throw new Error('Portal credentials (email & password) are required to run verification');
    }

    log('info', `Navigating to sign-in page: ${baseUrl}/sign-in`);
    await page.goto(`${baseUrl}/sign-in`, { waitUntil: 'domcontentloaded' });

    const emailInput = await resolveFirstVisible(page, PORTAL_SELECTORS.login.emailInput, 10_000);
    const passwordInput = await resolveFirstVisible(page, PORTAL_SELECTORS.login.passwordInput, 5_000);
    const submitBtn = await resolveFirstVisible(page, PORTAL_SELECTORS.login.submitButton, 5_000);

    if (!emailInput || !passwordInput || !submitBtn) {
      throw new Error('Could not locate login form inputs on portal sign-in page');
    }

    await emailInput.fill(email);
    await passwordInput.fill(password);
    await Promise.all([
      page.waitForLoadState('networkidle').catch(() => undefined),
      submitBtn.click(),
    ]);
    await page.waitForTimeout(500);
    log('success', `Authenticated as ${email}`);
  }

  private async navigateToAssignments(
    page: Page,
    baseUrl: string,
    log: (level: LogEntry['level'], msg: string) => void,
  ): Promise<void> {
    const normalizedBase = baseUrl.replace(/\/+$/, '');
    const getByLink = await resolveFirstVisible(page, PORTAL_SELECTORS.navigation.getByAssignmentLink, 2000);
    if (getByLink) {
      await getByLink.click();
      await page.waitForLoadState('domcontentloaded');
      log('info', 'Navigated to assignments directory');
      return;
    }

    const assessmentTab = await resolveFirstVisible(page, PORTAL_SELECTORS.navigation.assessmentTab, 2500);
    if (assessmentTab) {
      await assessmentTab.click();
      const assignmentsTab = await resolveFirstVisible(
        page,
        PORTAL_SELECTORS.navigation.assignmentsTab,
        3000,
      );
      if (assignmentsTab) {
        await assignmentsTab.click();
        const nestedGetBy = await resolveFirstVisible(
          page,
          PORTAL_SELECTORS.navigation.getByAssignmentLink,
          3000,
        );
        if (nestedGetBy) {
          await nestedGetBy.click();
          await page.waitForLoadState('domcontentloaded');
          log('info', 'Navigated to assignments directory via sidebar');
          return;
        }
      }
    }

    await page.goto(`${normalizedBase}/tutor/assignments/getByAssignment`, {
      waitUntil: 'domcontentloaded',
    });
    log('info', 'Navigated directly to /tutor/assignments/getByAssignment');
  }

  private async scanAssignments(
    page: Page,
    maxAssignments: number,
    log: (level: LogEntry['level'], msg: string) => void,
  ): Promise<AssignmentSummary[]> {
    const cards = page.locator(PORTAL_SELECTORS.assignments.card);
    const semanticCount = await cards.count();

    if (semanticCount > 0) {
      const results: AssignmentSummary[] = [];
      const limit = Math.min(semanticCount, maxAssignments);
      for (let idx = 0; idx < limit; idx += 1) {
        const card = cards.nth(idx);
        const assignmentId = (await card.getAttribute('data-assignment-id')) ?? `assignment-${idx + 1}`;
        const title =
          (await card.getAttribute('data-assignment-title')) ??
          ((await card.locator('[data-testid="assignment-title"]').textContent())?.trim() ||
            `Assignment ${idx + 1}`);
        const underReview = Number((await card.getAttribute('data-under-review')) ?? '1');
        const evaluated = Number((await card.getAttribute('data-evaluated')) ?? '0');
        const submissions = Number((await card.getAttribute('data-submissions')) ?? String(underReview));

        if (underReview > 0) {
          results.push({ index: idx, assignmentId, title, evaluated, underReview, submissions });
        }
      }
      log('info', `Scanned ${semanticCount} assignment(s); ${results.length} require verification`);
      return results;
    }

    const legacyResults: AssignmentSummary[] = [];
    for (let i = 2; i < maxAssignments + 2; i += 1) {
      const baseXpath = `/html/body/div[2]/main/div/div/div/astro-island/div/div[${i}]/div/div/div[2]`;
      const container = page.locator(`xpath=${baseXpath}`);
      if ((await container.count()) === 0) {
        break;
      }
      const evaluated = extractLeadingInt(await container.locator('xpath=./div[1]/div').textContent());
      const underReview = extractLeadingInt(await container.locator('xpath=./div[2]/div').textContent());
      const submissions = extractLeadingInt(await container.locator('xpath=./div[3]/div').textContent());
      if (underReview > 0) {
        legacyResults.push({
          index: i,
          assignmentId: `tutly-${i}`,
          title: `Assignment ${i - 1}`,
          evaluated,
          underReview,
          submissions,
        });
      }
    }
    log('info', `Found ${legacyResults.length} assignment(s) pending review`);
    return legacyResults;
  }

  private async collectAssignmentSubmissions(
    page: Page,
    request: WorkflowRunRequest,
    assignment: AssignmentSummary,
    downloadDir: string,
    log: (level: LogEntry['level'], msg: string) => void,
  ): Promise<SubmissionInput[]> {
    const semanticCard = page
      .locator(`${PORTAL_SELECTORS.assignments.card}[data-assignment-id="${assignment.assignmentId}"]`)
      .first();

    if ((await semanticCard.count()) > 0) {
      const viewBtn = semanticCard.locator('button, a').first();
      await Promise.all([
        page.waitForLoadState('domcontentloaded'),
        viewBtn.click(),
      ]);
    } else {
      const legacyBtn = page.locator(
        `xpath=/html/body/div[2]/main/div/div/div/astro-island/div/div[${assignment.index}]/div/div/div[2]/button`,
      );
      await legacyBtn.click();
      await page.waitForLoadState('domcontentloaded');
    }

    const evaluateBtn = await resolveFirstVisible(page, PORTAL_SELECTORS.assignments.evaluateButton, 4000);
    if (evaluateBtn) {
      await Promise.all([
        page.waitForLoadState('domcontentloaded'),
        evaluateBtn.click(),
      ]);
    }

    const items = page.locator(PORTAL_SELECTORS.submissions.item);
    const semanticItemsCount = await items.count();

    const inputs: SubmissionInput[] = [];
    if (semanticItemsCount > 0) {
      for (let i = 0; i < semanticItemsCount; i += 1) {
        this.assertNotCancelled();
        const item = page.locator(PORTAL_SELECTORS.submissions.item).nth(i);
        const needsReviewAttr = await item.getAttribute('data-needs-review');
        if (needsReviewAttr === 'false') continue;

        const submissionId = (await item.getAttribute('data-submission-id')) ?? `sub-${i + 1}`;
        const studentName = (await item.getAttribute('data-student-name')) ?? 'Unknown Student';
        const rollNumber = (await item.getAttribute('data-roll-number')) ?? 'UNKNOWN';
        const submittedAtIso = await item.getAttribute('data-submitted-at');

        await Promise.all([
          page.waitForLoadState('domcontentloaded'),
          item.click(),
        ]);

        const detail = page.locator(PORTAL_SELECTORS.submissions.detailContainer).first();
        const downloadLink = page.locator(PORTAL_SELECTORS.submissions.downloadLink).first();

        let fileName: string | null = await detail.getAttribute('data-file-name').catch(() => null);
        let localFilePath: string | null = null;

        if ((await downloadLink.count()) > 0) {
          const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: 10_000 }),
            downloadLink.click(),
          ]);
          const suggested = download.suggestedFilename();
          fileName = fileName || suggested;
          const targetPath = path.join(downloadDir, `${submissionId}_${suggested}`);
          await download.saveAs(targetPath);
          localFilePath = targetPath;
        }

        if (request.portal.applyPortalActions) {
          await this.tryApplyPortalAction(page, log);
        }

        inputs.push({
          submissionId,
          assignmentId: assignment.assignmentId,
          assignmentTitle: assignment.title,
          studentName,
          rollNumber,
          submittedAtIso,
          fileName,
          localFilePath,
        });

        await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
        await page
          .locator(PORTAL_SELECTORS.submissions.item)
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
          .catch(() => undefined);
      }
      return inputs;
    }

    const listContainer = await resolveFirstVisible(page, PORTAL_SELECTORS.submissions.listContainer, 5000);
    if (!listContainer) {
      log('warn', `No submission list found for "${assignment.title}"`);
      return inputs;
    }

    const links = listContainer.locator('xpath=./a');
    const count = await links.count();
    for (let i = 0; i < count; i += 1) {
      this.assertNotCancelled();
      const row = links.nth(i).locator('xpath=./div');
      const cls = (await row.getAttribute('class')) ?? '';
      if (cls.includes('text-green-500')) continue;

      const rowText = (await row.textContent())?.trim() ?? '';
      await row.click();
      await page.waitForLoadState('domcontentloaded');

      const submissionId = `${assignment.assignmentId}-row-${i + 1}`;
      const bodyText = (await page.locator('main').textContent()) ?? '';
      const rollMatch =
        bodyText.match(/\b([0-9]{2}[A-Z]{2,}[0-9]{2,})\b/i) ??
        rowText.match(/\b([0-9]{2}[A-Z]{2,}[0-9]{2,})\b/i);
      const timeAttr = await page.locator('time').first().getAttribute('datetime').catch(() => null);

      let fileName: string | null = null;
      let localFilePath: string | null = null;
      const downloadCandidate = page
        .locator('a[download], a[href*="download"], button:has-text("Download")')
        .first();
      if ((await downloadCandidate.count()) > 0) {
        try {
          const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: 8000 }),
            downloadCandidate.click(),
          ]);
          fileName = download.suggestedFilename();
          localFilePath = path.join(downloadDir, `${submissionId}_${fileName}`);
          await download.saveAs(localFilePath);
        } catch {
          log('warn', `Could not download attachment for ${submissionId}`);
        }
      }

      if (request.portal.applyPortalActions) {
        await this.tryApplyPortalAction(page, log);
      }

      inputs.push({
        submissionId,
        assignmentId: assignment.assignmentId,
        assignmentTitle: assignment.title,
        studentName: rowText || `Student ${i + 1}`,
        rollNumber: rollMatch?.[1] ?? 'UNKNOWN',
        submittedAtIso: timeAttr ?? null,
        fileName,
        localFilePath,
      });

      await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
    }

    return inputs;
  }

  private async tryApplyPortalAction(
    page: Page,
    log: (level: LogEntry['level'], msg: string) => void,
  ): Promise<void> {
    try {
      const editBtn = await resolveFirstVisible(page, PORTAL_SELECTORS.submissions.editButton, 2000);
      const scoreInput = await resolveFirstVisible(page, PORTAL_SELECTORS.submissions.scoreInput, 2000);
      if (editBtn && scoreInput) {
        await editBtn.click();
        await scoreInput.fill('10');
        await editBtn.click();
        log('info', 'Applied portal review score update');
      }
    } catch {
      log('warn', 'Skipped portal score update (controls unavailable)');
    }
  }

  private async returnToAssignmentsList(page: Page, baseUrl: string): Promise<void> {
    const normalizedBase = baseUrl.replace(/\/+$/, '');
    await page.goto(`${normalizedBase}/tutor/assignments/getByAssignment`, {
      waitUntil: 'domcontentloaded',
    });
  }

  private async logout(
    page: Page,
    log: (level: LogEntry['level'], msg: string) => void,
  ): Promise<void> {
    try {
      const profileMenu = await resolveFirstVisible(page, PORTAL_SELECTORS.logout.profileMenu, 2500);
      if (!profileMenu) return;
      await profileMenu.click();
      const logoutBtn = await resolveFirstVisible(page, PORTAL_SELECTORS.logout.logoutButton, 2500);
      if (logoutBtn) {
        await logoutBtn.click();
        log('info', 'Logged out of portal cleanly');
      }
    } catch {
      log('warn', 'Logout control not found; closing browser context');
    }
  }
}

function extractLeadingInt(raw: string | null): number {
  if (!raw) return 0;
  const parsed = Number.parseInt(raw.trim().split(/\s+/)[0] ?? '0', 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}
