// Orchestrates all six configurable submission checks and computes overall verification status.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {
  CheckResult,
  OverallStatus,
  SubmissionInput,
  SubmissionRecord,
  VerificationRules,
} from '../shared/types.js';
import { checkContent } from './contentCheck.js';
import { checkDeadline } from './deadlineCheck.js';
import { DuplicateTracker } from './duplicateCheck.js';
import { checkFileFormat } from './fileFormatCheck.js';
import { checkFileNaming } from './fileNamingCheck.js';
import { checkFilePresence } from './filePresenceCheck.js';

export class VerificationEngine {
  private readonly duplicateTracker = new DuplicateTracker();

  async verifySubmission(
    input: SubmissionInput,
    rules: VerificationRules,
  ): Promise<SubmissionRecord> {
    let buffer: Buffer | null = input.fileBuffer ?? null;
    if (!buffer && input.localFilePath) {
      try {
        buffer = await fs.readFile(input.localFilePath);
      } catch {
        buffer = null;
      }
    }

    const sha256 =
      buffer && buffer.length > 0
        ? crypto.createHash('sha256').update(buffer).digest('hex')
        : null;

    const presence = checkFilePresence(input, rules.filePresence);
    const format = checkFileFormat(input, buffer, rules.fileFormat);
    const naming = checkFileNaming(input, rules.fileNaming);
    const resolvedRollNumber =
      input.rollNumber && input.rollNumber !== 'UNKNOWN'
        ? input.rollNumber
        : naming.extractedRollNumber ?? 'UNKNOWN';

    const deadline = checkDeadline(input, rules.deadline);
    const duplicate = this.duplicateTracker.check(
      input,
      resolvedRollNumber,
      sha256,
      rules.duplicateDetection,
    );
    const content = checkContent(
      input,
      buffer,
      resolvedRollNumber,
      rules.contentVerification,
    );

    const checks: CheckResult[] = [
      presence,
      format,
      naming.result,
      deadline,
      duplicate,
      content,
    ];

    const overallStatus = computeOverallStatus(checks);

    return {
      submissionId: input.submissionId,
      assignmentId: input.assignmentId,
      assignmentTitle: input.assignmentTitle,
      studentName: input.studentName,
      rollNumber: resolvedRollNumber,
      submittedAtIso: input.submittedAtIso,
      fileName: input.fileName,
      fileSizeBytes: buffer?.length ?? 0,
      localFilePath: input.localFilePath,
      sha256,
      checks,
      overallStatus,
    };
  }
}

export function computeOverallStatus(checks: CheckResult[]): OverallStatus {
  if (checks.some((c) => c.status === 'fail')) {
    return 'failed';
  }
  if (checks.some((c) => c.status === 'warning')) {
    return 'flagged';
  }
  return 'verified';
}
