// Enforces configurable filename regex conventions and verifies embedded student roll numbers.
import { CheckResult, SubmissionInput, VerificationRules } from '../shared/types.js';

export interface NamingValidationOutput {
  result: CheckResult;
  extractedRollNumber: string | null;
}

export function checkFileNaming(
  input: SubmissionInput,
  rule: VerificationRules['fileNaming'],
): NamingValidationOutput {
  const label = 'File Naming';
  if (!rule.enabled) {
    return {
      result: { ruleId: 'fileNaming', label, status: 'skipped', message: 'Rule disabled by operator' },
      extractedRollNumber: null,
    };
  }

  if (!input.fileName) {
    return {
      result: {
        ruleId: 'fileNaming',
        label,
        status: 'fail',
        message: 'Cannot validate naming convention because no file was uploaded',
      },
      extractedRollNumber: null,
    };
  }

  let regex: RegExp;
  try {
    regex = new RegExp(rule.pattern, rule.caseSensitive ? '' : 'i');
  } catch (err) {
    return {
      result: {
        ruleId: 'fileNaming',
        label,
        status: 'fail',
        message: `Invalid naming pattern regex: ${err instanceof Error ? err.message : String(err)}`,
      },
      extractedRollNumber: null,
    };
  }

  const match = regex.exec(input.fileName);
  if (!match) {
    return {
      result: {
        ruleId: 'fileNaming',
        label,
        status: 'fail',
        message: `Filename "${input.fileName}" violates naming pattern ${rule.pattern}`,
        details: { fileName: input.fileName, pattern: rule.pattern },
      },
      extractedRollNumber: null,
    };
  }

  const extractedRoll = (match.groups?.roll ?? match[1] ?? '').trim() || null;

  if (
    rule.requireRollMatch &&
    extractedRoll &&
    input.rollNumber &&
    input.rollNumber !== 'UNKNOWN' &&
    extractedRoll.toUpperCase() !== input.rollNumber.trim().toUpperCase()
  ) {
    return {
      result: {
        ruleId: 'fileNaming',
        label,
        status: 'fail',
        message: `Filename roll number "${extractedRoll}" does not match portal roll "${input.rollNumber}"`,
        details: { extractedRoll, portalRoll: input.rollNumber },
      },
      extractedRollNumber: extractedRoll,
    };
  }

  return {
    result: {
      ruleId: 'fileNaming',
      label,
      status: 'pass',
      message: extractedRoll
        ? `Matches naming convention (Roll: ${extractedRoll})`
        : `Matches naming convention: ${input.fileName}`,
      details: { extractedRoll },
    },
    extractedRollNumber: extractedRoll,
  };
}
