// Validates whether a student submission includes a non-empty uploaded file attachment.
import { CheckResult, SubmissionInput, VerificationRules } from '../shared/types.js';

export function checkFilePresence(
  input: SubmissionInput,
  rule: VerificationRules['filePresence'],
): CheckResult {
  const label = 'File Presence';
  if (!rule.enabled) {
    return { ruleId: 'filePresence', label, status: 'skipped', message: 'Rule disabled by operator' };
  }

  const hasFileName = Boolean(input.fileName && input.fileName.trim().length > 0);
  const hasPayload = Boolean(
    (input.fileBuffer && input.fileBuffer.length > 0) ||
      (input.localFilePath && input.localFilePath.trim().length > 0),
  );

  if (rule.requireAttachment && (!hasFileName || !hasPayload)) {
    return {
      ruleId: 'filePresence',
      label,
      status: 'fail',
      message: 'Submission is missing an uploaded file attachment',
      details: { hasFileName, hasPayload },
    };
  }

  if (!hasFileName) {
    return {
      ruleId: 'filePresence',
      label,
      status: 'warning',
      message: 'Submission has no file name recorded',
    };
  }

  return {
    ruleId: 'filePresence',
    label,
    status: 'pass',
    message: `Uploaded file detected: ${input.fileName}`,
  };
}
