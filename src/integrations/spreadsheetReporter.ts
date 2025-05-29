// Generates Excel (.xlsx), CSV, and optional Google Sheets tracking reports of student roll numbers and verification outcomes.
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { google } from 'googleapis';
import {
  CheckResult,
  IntegrationsConfig,
  RuleId,
  SubmissionRecord,
  WorkflowRunState,
} from '../shared/types.js';
import { resolveGoogleAuth } from './googleAuth.js';

export interface SpreadsheetOutput {
  xlsxPath?: string;
  csvPath?: string;
  googleSheetsRange?: string;
}

const RULE_ORDER: RuleId[] = [
  'filePresence',
  'fileFormat',
  'fileNaming',
  'deadline',
  'duplicateDetection',
  'contentVerification',
];

function getCheckStatus(checks: CheckResult[], ruleId: RuleId): string {
  return checks.find((c) => c.ruleId === ruleId)?.status.toUpperCase() ?? 'N/A';
}

function summarizeIssues(checks: CheckResult[]): string {
  const issues = checks
    .filter((c) => c.status === 'fail' || c.status === 'warning')
    .map((c) => `[${c.label}] ${c.message}`);
  return issues.length > 0 ? issues.join(' | ') : 'All enabled checks passed';
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export class SpreadsheetReporter {
  constructor(private readonly config: IntegrationsConfig['spreadsheet']) {}

  async generateReport(run: WorkflowRunState): Promise<SpreadsheetOutput> {
    if (!this.config.enabled) {
      return {};
    }

    const outputDir = path.resolve(this.config.outputDir || 'artifacts/reports');
    await fs.mkdir(outputDir, { recursive: true });

    const output: SpreadsheetOutput = {};
    const headers = [
      'Roll Number',
      'Student Name',
      'Assignment',
      'Submission ID',
      'File Name',
      'File Size (KB)',
      'Submitted At',
      'Overall Status',
      'File Presence',
      'File Format',
      'File Naming',
      'Deadline',
      'Duplicate Detection',
      'Content Verification',
      'SHA-256',
      'Google Drive Link',
      'Notes',
    ];

    const rows = run.results.map((record) => buildRowValues(record));

    if (this.config.format === 'xlsx' || this.config.format === 'both') {
      const xlsxPath = path.join(outputDir, `verification-report-${run.runId}.xlsx`);
      await this.writeXlsx(xlsxPath, run, headers, rows);
      output.xlsxPath = xlsxPath;
    }

    if (this.config.format === 'csv' || this.config.format === 'both') {
      const csvPath = path.join(outputDir, `verification-report-${run.runId}.csv`);
      const lines = [
        headers.map(csvEscape).join(','),
        ...rows.map((row) => row.map((cell) => csvEscape(String(cell ?? ''))).join(',')),
      ];
      await fs.writeFile(csvPath, lines.join('\n'), 'utf8');
      output.csvPath = csvPath;
    }

    const sheetsId =
      this.config.googleSheetsId.trim() || process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() || '';
    if (sheetsId && rows.length > 0) {
      output.googleSheetsRange = await this.appendToGoogleSheets(sheetsId, headers, rows);
    }

    return output;
  }

  private async writeXlsx(
    xlsxPath: string,
    run: WorkflowRunState,
    headers: string[],
    rows: Array<Array<string | number>>,
  ): Promise<void> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Tutly Workflow Verifier';
    workbook.created = new Date();

    const summarySheet = workbook.addWorksheet('Summary');
    summarySheet.columns = [
      { header: 'Metric', key: 'metric', width: 28 },
      { header: 'Value', key: 'value', width: 48 },
    ];
    summarySheet.addRows([
      { metric: 'Run ID', value: run.runId },
      { metric: 'Trigger Source', value: run.triggerSource },
      { metric: 'Started At', value: run.startedAtIso ?? '' },
      { metric: 'Completed At', value: run.completedAtIso ?? new Date().toISOString() },
      { metric: 'Total Submissions', value: run.results.length },
      { metric: 'Verified', value: run.progress.verifiedCount },
      { metric: 'Flagged (Warnings)', value: run.progress.flaggedCount },
      { metric: 'Failed', value: run.progress.failedCount },
      { metric: 'Google Drive Uploads', value: run.progress.uploadedCount },
    ]);
    styleHeaderRow(summarySheet.getRow(1));

    const detailsSheet = workbook.addWorksheet('Submissions');
    detailsSheet.addRow(headers);
    styleHeaderRow(detailsSheet.getRow(1));

    for (const rowValues of rows) {
      const row = detailsSheet.addRow(rowValues);
      const statusCell = row.getCell(8);
      const statusText = String(statusCell.value ?? '');
      if (statusText === 'VERIFIED') {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
        statusCell.font = { bold: true, color: { argb: 'FF065F46' } };
      } else if (statusText === 'FLAGGED') {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        statusCell.font = { bold: true, color: { argb: 'FF92400E' } };
      } else {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        statusCell.font = { bold: true, color: { argb: 'FF991B1B' } };
      }
    }

    detailsSheet.columns.forEach((column, idx) => {
      column.width = idx === headers.length - 1 ? 48 : idx === 15 ? 42 : 20;
    });

    await workbook.xlsx.writeFile(xlsxPath);
  }

  private async appendToGoogleSheets(
    spreadsheetId: string,
    headers: string[],
    rows: Array<Array<string | number>>,
  ): Promise<string | undefined> {
    const auth = await resolveGoogleAuth(['https://www.googleapis.com/auth/spreadsheets']);
    const sheets = google.sheets({ version: 'v4', auth });
    const response = await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'Submissions!A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [headers, ...rows],
      },
    });
    return response.data.updates?.updatedRange ?? 'Submissions!A1';
  }
}

function buildRowValues(record: SubmissionRecord): Array<string | number> {
  return [
    record.rollNumber,
    record.studentName,
    record.assignmentTitle,
    record.submissionId,
    record.fileName ?? '(missing)',
    Number((record.fileSizeBytes / 1024).toFixed(2)),
    record.submittedAtIso ?? '',
    record.overallStatus.toUpperCase(),
    ...RULE_ORDER.map((ruleId) => getCheckStatus(record.checks, ruleId)),
    record.sha256 ?? '',
    record.driveUpload?.webViewLink ?? '',
    summarizeIssues(record.checks),
  ];
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
}
