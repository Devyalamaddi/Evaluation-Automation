// End-to-end Playwright test verifying UI button execution, portal downloads, all six checks, and report exports.
import { ChildProcess, spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import AdmZip from 'adm-zip';
import express from 'express';
import { expect, test } from '@playwright/test';

interface TestFixture {
  submissionId: string;
  studentName: string;
  rollNumber: string;
  submittedAtIso: string;
  fileName: string | null;
  fileBuffer?: Buffer;
  contentType?: string;
}

let appServerProcess: ChildProcess;
let fixturePortalServer: http.Server;
let appBaseUrl: string;
let fixturePortalUrl: string;

function buildValidPdf(rollNumber: string, textBody: string): Buffer {
  const safeText = `${rollNumber} ${textBody}`.replace(/[()\\]/g, ' ');
  return Buffer.from(
    `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n4 0 obj << /Length ${safeText.length + 30} >> stream\nBT (${safeText}) Tj ET\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`,
    'latin1',
  );
}

function buildValidZip(rollNumber: string, codeBody: string): Buffer {
  const zip = new AdmZip();
  zip.addFile('solution.ts', Buffer.from(`const roll = "${rollNumber}";\n${codeBody}\n`, 'utf8'));
  return zip.toBuffer();
}

function buildTestFixtures(): TestFixture[] {
  const duplicateBuffer = Buffer.from(
    'Student Roll: 22CS100. Graph traversal algorithms, asymptotic complexity analysis, and verification summary.',
    'utf8',
  );

  return [
    {
      submissionId: 'sub-100',
      studentName: 'Priya Nair',
      rollNumber: '22CS100',
      submittedAtIso: '2025-06-01T14:00:00.000Z',
      fileName: '22CS100_Assignment1.txt',
      fileBuffer: duplicateBuffer,
      contentType: 'text/plain',
    },
    {
      submissionId: 'sub-101',
      studentName: 'Aarav Sharma',
      rollNumber: '22CS101',
      submittedAtIso: '2025-06-01T15:30:00.000Z',
      fileName: '22CS101_Assignment1.pdf',
      fileBuffer: buildValidPdf(
        '22CS101',
        'Automated Verification Report with full architecture and complexity evaluation.',
      ),
      contentType: 'application/pdf',
    },
    {
      submissionId: 'sub-102',
      studentName: 'Diya Patel',
      rollNumber: '22CS102',
      submittedAtIso: '2025-06-05T18:05:00.000Z',
      fileName: '22CS102_Assignment1.zip',
      fileBuffer: buildValidZip(
        '22CS102',
        'export function sum(nums: number[]): number { return nums.reduce((a, b) => a + b, 0); }',
      ),
      contentType: 'application/zip',
    },
    {
      submissionId: 'sub-103',
      studentName: 'Rohan Verma',
      rollNumber: '22CS103',
      submittedAtIso: '2025-06-01T12:00:00.000Z',
      fileName: null,
    },
    {
      submissionId: 'sub-104',
      studentName: 'Ananya Rao',
      rollNumber: '22CS104',
      submittedAtIso: '2025-06-01T11:00:00.000Z',
      fileName: '22CS104_Assignment1.pdf',
      fileBuffer: Buffer.from(
        'This plain text document was renamed to .pdf without a valid %PDF- binary header.',
        'utf8',
      ),
      contentType: 'application/pdf',
    },
    {
      submissionId: 'sub-105',
      studentName: 'Kabir Nair',
      rollNumber: '22CS105',
      submittedAtIso: '2025-06-01T10:00:00.000Z',
      fileName: 'submission_final_version.txt',
      fileBuffer: Buffer.from(
        '22CS105 implementation notes covering system architecture and verification tests.',
        'utf8',
      ),
      contentType: 'text/plain',
    },
    {
      submissionId: 'sub-106',
      studentName: 'Meera Iyer',
      rollNumber: '22CS106',
      submittedAtIso: '2025-06-06T04:30:00.000Z',
      fileName: '22CS106_Assignment1.txt',
      fileBuffer: Buffer.from(
        '22CS106 complete lab report uploaded significantly past the submission deadline.',
        'utf8',
      ),
      contentType: 'text/plain',
    },
    {
      submissionId: 'sub-101-dup',
      studentName: 'Aarav Sharma',
      rollNumber: '22CS101',
      submittedAtIso: '2025-06-01T16:10:00.000Z',
      fileName: '22CS101_Assignment1_resubmit.txt',
      fileBuffer: Buffer.from(
        '22CS101 duplicate resubmission attempt by the same student roll number.',
        'utf8',
      ),
      contentType: 'text/plain',
    },
    {
      submissionId: 'sub-107',
      studentName: 'Vikram Joshi',
      rollNumber: '22CS107',
      submittedAtIso: '2025-06-01T16:20:00.000Z',
      fileName: '22CS107_Assignment1.txt',
      fileBuffer: duplicateBuffer,
      contentType: 'text/plain',
    },
    {
      submissionId: 'sub-108',
      studentName: 'Sneha Kulkarni',
      rollNumber: '22CS108',
      submittedAtIso: '2025-06-01T16:30:00.000Z',
      fileName: '22CS108_Assignment1.txt',
      fileBuffer: Buffer.from(
        '22CS108 submission containing DISALLOWED_MARKER text rejected by content verification.',
        'utf8',
      ),
      contentType: 'text/plain',
    },
  ];
}

async function startTestPortalFixture(): Promise<{ server: http.Server; url: string }> {
  const fixtures = buildTestFixtures();
  const byId = new Map(fixtures.map((f) => [f.submissionId, f]));
  const portalApp = express();

  portalApp.get('/sign-in', (_req, res) => {
    res.type('html').send(`<!doctype html><html><body>
      <form method="GET" action="/tutor/dashboard">
        <input data-testid="email-input" type="email" name="email" required />
        <input data-testid="password-input" type="password" name="password" required />
        <button data-testid="login-submit" type="submit">Sign In</button>
      </form></body></html>`);
  });

  portalApp.get('/tutor/dashboard', (_req, res) => {
    res.type('html').send(`<!doctype html><html><body>
      <a data-testid="get-by-assignment" href="/tutor/assignments/getByAssignment">Get by assignment</a>
      </body></html>`);
  });

  portalApp.get('/tutor/assignments/getByAssignment', (_req, res) => {
    res.type('html').send(`<!doctype html><html><body>
      <header>
        <button data-testid="profile-menu" type="button" onclick="document.getElementById('m').hidden=false">Profile</button>
        <div id="m" hidden><a data-testid="logout-button" href="/sign-in">Logout</a></div>
      </header>
      <div data-testid="assignment-card" data-assignment-id="asg-1" data-assignment-title="Systems Lab 1" data-evaluated="0" data-under-review="${fixtures.length}" data-submissions="${fixtures.length}">
        <h2 data-testid="assignment-title">Systems Lab 1</h2>
        <a href="/tutor/assignments/asg-1">View Details</a>
      </div></body></html>`);
  });

  portalApp.get('/tutor/assignments/asg-1', (_req, res) => {
    res.type('html').send(`<!doctype html><html><body>
      <a data-testid="evaluate-assignment" href="/tutor/assignments/asg-1/submissions"><button type="button">Evaluate</button></a>
      </body></html>`);
  });

  portalApp.get('/tutor/assignments/asg-1/submissions', (_req, res) => {
    const items = fixtures
      .map(
        (s) =>
          `<a data-testid="submission-item" data-submission-id="${s.submissionId}" data-student-name="${s.studentName}" data-roll-number="${s.rollNumber}" data-submitted-at="${s.submittedAtIso}" data-needs-review="true" href="/tutor/submissions/${s.submissionId}"><div>${s.rollNumber}</div></a>`,
      )
      .join('');
    res.type('html').send(`<!doctype html><html><body><div data-testid="submissions-list">${items}</div></body></html>`);
  });

  portalApp.get('/tutor/submissions/:id', (req, res) => {
    const s = byId.get(req.params.id);
    if (!s) {
      res.status(404).send('Not found');
      return;
    }
    const dl = s.fileName
      ? `<a data-testid="submission-download" href="/downloads/${s.submissionId}" download="${s.fileName}">Download</a>`
      : '';
    res.type('html').send(`<!doctype html><html><body>
      <div data-testid="submission-detail" data-submission-id="${s.submissionId}" data-roll-number="${s.rollNumber}" data-file-name="${s.fileName ?? ''}">${dl}</div>
      </body></html>`);
  });

  portalApp.get('/downloads/:id', (req, res) => {
    const s = byId.get(req.params.id);
    if (!s || !s.fileName || !s.fileBuffer) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('Content-Disposition', `attachment; filename="${s.fileName}"`);
    res.type(s.contentType ?? 'application/octet-stream').send(s.fileBuffer);
  });

  const server = await new Promise<http.Server>((resolve) => {
    const srv = portalApp.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { server, url: `http://127.0.0.1:${port}` };
}

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(url: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server at ${url} did not become healthy within ${timeoutMs}ms`);
}

test.beforeAll(async () => {
  const fixture = await startTestPortalFixture();
  fixturePortalServer = fixture.server;
  fixturePortalUrl = fixture.url;

  const port = await findFreePort();
  appBaseUrl = `http://127.0.0.1:${port}`;
  appServerProcess = spawn(process.execPath, ['dist/server/server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port) },
    stdio: 'pipe',
  });

  await waitForHealth(appBaseUrl);
});

test.afterAll(async () => {
  if (appServerProcess && !appServerProcess.killed) {
    appServerProcess.kill();
  }
  await new Promise<void>((resolve, reject) => {
    fixturePortalServer.close((err) => (err ? reject(err) : resolve()));
  });
});

test('operator-triggered Playwright workflow verifies all 6 checks and exports spreadsheet reports', async ({
  page,
}) => {
  await page.goto(appBaseUrl);

  await expect(page.getByRole('heading', { name: 'Tutly Workflow Verifier' })).toBeVisible();
  await expect(page.getByTestId('workflow-status')).toHaveText('idle');

  await page.getByTestId('portal-url-input').fill(fixturePortalUrl);
  await page.getByTestId('portal-email-input').fill('tutor@tutly.in');
  await page.getByTestId('portal-password-input').fill('test-secret');
  await page.getByTestId('drive-enabled-toggle').uncheck();
  await page.getByTestId('deadline-input').fill('2025-06-05T18:00:00.000Z');
  await page.getByTestId('forbidden-patterns-input').fill('DISALLOWED_MARKER');

  await page.getByTestId('trigger-workflow-btn').click();

  await expect(page.getByTestId('workflow-status')).toHaveText('completed', {
    timeout: 45_000,
  });

  await expect(page.getByTestId('kpi-total')).toHaveText('10');
  await expect(page.getByTestId('kpi-verified')).toHaveText('2');
  await expect(page.getByTestId('kpi-flagged')).toHaveText('1');
  await expect(page.getByTestId('kpi-failed')).toHaveText('7');

  await expect(page.getByTestId('result-row-sub-100')).toContainText('verified');
  await expect(page.getByTestId('result-row-sub-101')).toContainText('verified');
  await expect(page.getByTestId('result-row-sub-102')).toContainText('flagged');
  await expect(page.getByTestId('result-row-sub-103')).toContainText('File Presence: fail');
  await expect(page.getByTestId('result-row-sub-104')).toContainText('File Format: fail');
  await expect(page.getByTestId('result-row-sub-105')).toContainText('File Naming: fail');
  await expect(page.getByTestId('result-row-sub-106')).toContainText('Submission Deadline: fail');
  await expect(page.getByTestId('result-row-sub-101-dup')).toContainText('Duplicate Detection: fail');
  await expect(page.getByTestId('result-row-sub-107')).toContainText('Duplicate Detection: fail');
  await expect(page.getByTestId('result-row-sub-108')).toContainText('Content Verification: fail');

  const xlsxBtn = page.getByTestId('download-xlsx-btn');
  const csvBtn = page.getByTestId('download-csv-btn');
  await expect(xlsxBtn).toBeVisible();
  await expect(csvBtn).toBeVisible();

  const csvHref = await csvBtn.getAttribute('href');
  expect(csvHref).toBeTruthy();

  const csvRes = await page.request.get(`${appBaseUrl}${csvHref}`);
  expect(csvRes.status()).toBe(200);
  const csvBody = await csvRes.text();
  expect(csvBody).toContain('22CS100');
  expect(csvBody).toContain('22CS108');
});
