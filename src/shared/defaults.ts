// Factory helpers providing default portal, verification rule, and integration configurations.
import {
  IntegrationsConfig,
  PortalConfig,
  VerificationRules,
  WorkflowRunRequest,
} from './types.js';

export function createDefaultRules(): VerificationRules {
  return {
    filePresence: {
      enabled: true,
      requireAttachment: true,
    },
    fileFormat: {
      enabled: true,
      allowedExtensions: ['.pdf', '.zip', '.docx', '.txt', '.py', '.ts'],
      verifyMagicBytes: true,
      maxFileSizeBytes: 15 * 1024 * 1024,
    },
    fileNaming: {
      enabled: true,
      pattern: '^(?<roll>[A-Za-z0-9-]+)_[A-Za-z0-9_-]+\\.[A-Za-z0-9]+$',
      caseSensitive: false,
      requireRollMatch: true,
    },
    deadline: {
      enabled: true,
      dueAtIso: '',
      graceMinutes: 15,
      treatGraceAsWarning: true,
    },
    duplicateDetection: {
      enabled: true,
      checkDuplicateRollNumbers: true,
      checkDuplicateContentHash: true,
    },
    contentVerification: {
      enabled: true,
      minBytes: 64,
      requiredKeywords: [],
      forbiddenPatterns: [],
      requireRollNumberInContent: false,
    },
  };
}

export function createDefaultPortalConfig(): PortalConfig {
  return {
    baseUrl: 'https://learn.tutly.in',
    email: '',
    password: '',
    headless: true,
    applyPortalActions: false,
    maxAssignments: 28,
    downloadDir: 'artifacts/downloads',
  };
}

export function createDefaultIntegrationsConfig(): IntegrationsConfig {
  return {
    googleDrive: {
      enabled: true,
      folderId: '',
      createRollSubfolders: true,
    },
    spreadsheet: {
      enabled: true,
      outputDir: 'artifacts/reports',
      format: 'both',
      googleSheetsId: '',
    },
  };
}

export function createDefaultWorkflowRequest(): WorkflowRunRequest {
  return {
    triggerSource: 'ui-button',
    portal: createDefaultPortalConfig(),
    rules: createDefaultRules(),
    integrations: createDefaultIntegrationsConfig(),
  };
}
