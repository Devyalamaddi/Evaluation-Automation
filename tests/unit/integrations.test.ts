// Unit tests for Google Drive API folder/file creation and Excel/CSV spreadsheet reporting.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SubmissionRecord, WorkflowRunState } from '../../src/shared/types.js';

const { mockFilesList, mockFilesCreate, mockSheetsAppend } = vi.hoisted(() => ({
  mockFilesList: vi.fn(),
  mockFilesCreate: vi.fn(),
  mockSheetsAppend: vi.fn(),
}));

vi.mock('googleapis', () => {
  class MockJwt {
    constructor(public readonly opts: unknown) {}
  }
  class MockOAuth2 {
    setCredentials = vi.fn();
  }
  return {
    google: {
      auth: {
        JWT: MockJwt,
        OAuth2: MockOAuth2,
      },
      drive: () => ({
        files: {
          list: mockFilesList,
          create: mockFilesCreate,
        },
      }),
      sheets: () => ({
        spreadsheets: {
          values: {
            append: mockSheetsAppend,
          },
        },
      }),
    },
  };
});

import { GoogleDriveUploader } from '../../src/integrations/googleDrive.js';
import { SpreadsheetReporter } from '../../src/integrations/spreadsheetReporter.js';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tutly-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.clearAllMocks();
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  await Promise.all(
    tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe('GoogleDriveUploader & SpreadsheetReporter', () => {
  it('uploads submission files via Drive v3 API and writes Excel/CSV reports with roll numbers', async () => {
    const tempDir = await makeTempDir();
    const sampleFile = path.join(tempDir, '22CS101_Lab1.txt');
    await fs.writeFile(sampleFile, '22CS101 valid student deliverable content', 'utf8');

    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      client_email: 'verifier@tutly-automation.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\nTEST_KEY\n-----END PRIVATE KEY-----\n',
    });

    mockFilesList.mockResolvedValue({ data: { files: [] } });
    mockFilesCreate
      .mockResolvedValueOnce({ data: { id: 'folder-asg-1' } })
      .mockResolvedValueOnce({ data: { id: 'folder-roll-22cs101' } })
      .mockResolvedValueOnce({
        data: {
          id: 'drive-file-101',
          webViewLink: 'https://drive.google.com/file/d/drive-file-101/view',
        },
      });

    const record: SubmissionRecord = {
      submissionId: 'sub-101',
      assignmentId: 'asg-1',
      assignmentTitle: 'Systems Lab 1',
      studentName: 'Aarav Sharma',
      rollNumber: '22CS101',
      submittedAtIso: '2025-06-01T12:00:00.000Z',
      fileName: '22CS101_Lab1.txt',
      fileSizeBytes: 42,
      localFilePath: sampleFile,
      sha256: 'abc123def456',
      overallStatus: 'verified',
      checks: [
        { ruleId: 'filePresence', label: 'File Presence', status: 'pass', message: 'Uploaded' },
        { ruleId: 'fileFormat', label: 'File Format', status: 'pass', message: 'Valid .txt' },
        { ruleId: 'fileNaming', label: 'File Naming', status: 'pass', message: 'Matches pattern' },
        { ruleId: 'deadline', label: 'Submission Deadline', status: 'pass', message: 'On time' },
        { ruleId: 'duplicateDetection', label: 'Duplicate Detection', status: 'pass', message: 'Unique' },
        { ruleId: 'contentVerification', label: 'Content Verification', status: 'pass', message: 'Valid' },
      ],
    };

    const uploader = new GoogleDriveUploader({
      enabled: true,
      folderId: 'root-folder-1',
      createRollSubfolders: true,
    });

    const upload = await uploader.uploadSubmission(record);
    expect(upload?.fileId).toBe('drive-file-101');
    expect(upload?.folderPath).toBe('Systems Lab 1/22CS101');
    expect(upload?.webViewLink).toBe('https://drive.google.com/file/d/drive-file-101/view');
    expect(mockFilesCreate).toHaveBeenCalledTimes(3);
    record.driveUpload = upload;

    const reportDir = path.join(tempDir, 'reports');
    const reporter = new SpreadsheetReporter({
      enabled: true,
      outputDir: reportDir,
      format: 'both',
      googleSheetsId: '',
    });

    const runState: WorkflowRunState = {
      runId: 'run-test',
      status: 'completed',
      triggerSource: 'ui-button',
      startedAtIso: '2025-06-02T10:00:00.000Z',
      completedAtIso: '2025-06-02T10:01:00.000Z',
      progress: {
        totalAssignments: 1,
        processedAssignments: 1,
        totalSubmissions: 1,
        processedSubmissions: 1,
        verifiedCount: 1,
        flaggedCount: 0,
        failedCount: 0,
        uploadedCount: 1,
      },
      logs: [],
      results: [record],
      reportPaths: {},
    };

    const output = await reporter.generateReport(runState);
    expect(output.xlsxPath).toBeDefined();
    expect(output.csvPath).toBeDefined();

    const csvText = await fs.readFile(output.csvPath!, 'utf8');
    expect(csvText).toContain('22CS101');
    expect(csvText).toContain('VERIFIED');
    expect(csvText).toContain('https://drive.google.com/file/d/drive-file-101/view');

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(output.xlsxPath!);
    const submissionsSheet = workbook.getWorksheet('Submissions');
    expect(submissionsSheet).toBeDefined();
    expect(submissionsSheet?.getRow(2).getCell(1).value).toBe('22CS101');
    expect(submissionsSheet?.getRow(2).getCell(8).value).toBe('VERIFIED');
  });
});
