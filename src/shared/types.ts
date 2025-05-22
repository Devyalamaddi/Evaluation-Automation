// Zod schemas and TypeScript domain types for workflow rules, portal config, and verification results.
import { z } from 'zod';

export const RuleIdSchema = z.enum([
  'filePresence',
  'fileFormat',
  'fileNaming',
  'deadline',
  'duplicateDetection',
  'contentVerification',
]);
export type RuleId = z.infer<typeof RuleIdSchema>;

export const CheckStatusSchema = z.enum(['pass', 'fail', 'warning', 'skipped']);
export type CheckStatus = z.infer<typeof CheckStatusSchema>;

export const OverallStatusSchema = z.enum(['verified', 'flagged', 'failed']);
export type OverallStatus = z.infer<typeof OverallStatusSchema>;

export const VerificationRulesSchema = z.object({
  filePresence: z.object({
    enabled: z.boolean().default(true),
    requireAttachment: z.boolean().default(true),
  }),
  fileFormat: z.object({
    enabled: z.boolean().default(true),
    allowedExtensions: z.array(z.string()).default(['.pdf', '.zip', '.docx', '.txt', '.py', '.ts']),
    verifyMagicBytes: z.boolean().default(true),
    maxFileSizeBytes: z.number().int().positive().default(15 * 1024 * 1024),
  }),
  fileNaming: z.object({
    enabled: z.boolean().default(true),
    pattern: z.string().default('^(?<roll>[A-Za-z0-9-]+)_[A-Za-z0-9_-]+\\.[A-Za-z0-9]+$'),
    caseSensitive: z.boolean().default(false),
    requireRollMatch: z.boolean().default(true),
  }),
  deadline: z.object({
    enabled: z.boolean().default(true),
    dueAtIso: z.string().default(''),
    graceMinutes: z.number().int().min(0).default(15),
    treatGraceAsWarning: z.boolean().default(true),
  }),
  duplicateDetection: z.object({
    enabled: z.boolean().default(true),
    checkDuplicateRollNumbers: z.boolean().default(true),
    checkDuplicateContentHash: z.boolean().default(true),
  }),
  contentVerification: z.object({
    enabled: z.boolean().default(true),
    minBytes: z.number().int().min(0).default(64),
    requiredKeywords: z.array(z.string()).default([]),
    forbiddenPatterns: z.array(z.string()).default([]),
    requireRollNumberInContent: z.boolean().default(false),
  }),
});
export type VerificationRules = z.infer<typeof VerificationRulesSchema>;

export const PortalConfigSchema = z.object({
  baseUrl: z.string().url().default('https://learn.tutly.in'),
  email: z.string().default(''),
  password: z.string().default(''),
  headless: z.boolean().default(true),
  applyPortalActions: z.boolean().default(false),
  maxAssignments: z.number().int().min(1).max(100).default(28),
  downloadDir: z.string().default('artifacts/downloads'),
});
export type PortalConfig = z.infer<typeof PortalConfigSchema>;

export const IntegrationsConfigSchema = z.object({
  googleDrive: z.object({
    enabled: z.boolean().default(true),
    folderId: z.string().default(''),
    createRollSubfolders: z.boolean().default(true),
  }),
  spreadsheet: z.object({
    enabled: z.boolean().default(true),
    outputDir: z.string().default('artifacts/reports'),
    format: z.enum(['xlsx', 'csv', 'both']).default('both'),
    googleSheetsId: z.string().default(''),
  }),
});
export type IntegrationsConfig = z.infer<typeof IntegrationsConfigSchema>;

export const WorkflowRunRequestSchema = z.object({
  triggerSource: z.enum(['ui-button', 'cli-manual']).default('ui-button'),
  portal: PortalConfigSchema,
  rules: VerificationRulesSchema,
  integrations: IntegrationsConfigSchema,
});
export type WorkflowRunRequest = z.infer<typeof WorkflowRunRequestSchema>;

export interface CheckResult {
  ruleId: RuleId;
  label: string;
  status: CheckStatus;
  message: string;
  details?: Record<string, unknown>;
}

export interface DriveUploadResult {
  fileId: string;
  webViewLink: string;
  uploadedAtIso: string;
  folderPath: string;
}

export interface SubmissionInput {
  submissionId: string;
  assignmentId: string;
  assignmentTitle: string;
  studentName: string;
  rollNumber: string;
  submittedAtIso: string | null;
  fileName: string | null;
  localFilePath: string | null;
  fileBuffer?: Buffer | null;
}

export interface SubmissionRecord {
  submissionId: string;
  assignmentId: string;
  assignmentTitle: string;
  studentName: string;
  rollNumber: string;
  submittedAtIso: string | null;
  fileName: string | null;
  fileSizeBytes: number;
  localFilePath: string | null;
  sha256: string | null;
  checks: CheckResult[];
  overallStatus: OverallStatus;
  driveUpload?: DriveUploadResult;
}

export interface LogEntry {
  timestampIso: string;
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
}

export interface WorkflowProgress {
  totalAssignments: number;
  processedAssignments: number;
  totalSubmissions: number;
  processedSubmissions: number;
  verifiedCount: number;
  flaggedCount: number;
  failedCount: number;
  uploadedCount: number;
}

export interface WorkflowRunState {
  runId: string;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';
  triggerSource: 'ui-button' | 'cli-manual';
  startedAtIso: string | null;
  completedAtIso: string | null;
  errorMessage?: string;
  progress: WorkflowProgress;
  logs: LogEntry[];
  results: SubmissionRecord[];
  reportPaths: {
    xlsxPath?: string;
    csvPath?: string;
    googleSheetsRange?: string;
  };
}
