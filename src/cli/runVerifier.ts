// Provides an operator CLI entrypoint to manually trigger the Playwright verification workflow.
import dotenv from 'dotenv';
import { TutlyWorkflowVerifier } from '../automation/tutlyWorkflow.js';
import { createDefaultWorkflowRequest } from '../shared/defaults.js';

dotenv.config();

function getArgValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index >= 0 && index + 1 < args.length) {
    return args[index + 1];
  }
  return undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const flagSet = new Set(args);

  const request = createDefaultWorkflowRequest();
  request.triggerSource = 'cli-manual';
  request.portal.baseUrl =
    getArgValue(args, '--url') ?? process.env.TUTLY_BASE_URL ?? request.portal.baseUrl;
  request.portal.email = process.env.TUTLY_EMAIL ?? '';
  request.portal.password = process.env.TUTLY_PASSWORD ?? '';
  request.portal.headless = flagSet.has('--headed') ? false : process.env.HEADLESS !== 'false';
  request.portal.applyPortalActions =
    flagSet.has('--apply') || process.env.APPLY_PORTAL_ACTIONS === 'true';

  const deadlineArg = getArgValue(args, '--deadline');
  if (deadlineArg) {
    request.rules.deadline.dueAtIso = deadlineArg;
  }

  request.integrations.googleDrive.enabled =
    !flagSet.has('--no-drive') && process.env.GOOGLE_DRIVE_ENABLED !== 'false';
  request.integrations.googleDrive.folderId = process.env.GOOGLE_DRIVE_FOLDER_ID ?? '';
  request.integrations.spreadsheet.googleSheetsId =
    process.env.GOOGLE_SHEETS_SPREADSHEET_ID ?? '';

  const runId = `cli-${Date.now()}`;
  const verifier = new TutlyWorkflowVerifier();

  const result = await verifier.run(runId, request, {
    onLog: (entry) => {
      console.log(`[${entry.timestampIso}] [${entry.level.toUpperCase()}] ${entry.message}`);
    },
  });

  if (result.status !== 'completed') {
    process.exitCode = 1;
  }
}

void main();
