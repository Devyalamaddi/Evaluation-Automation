// Detects duplicate student roll-number uploads and identical SHA-256 content hashes per assignment.
import { CheckResult, SubmissionInput, VerificationRules } from '../shared/types.js';

export class DuplicateTracker {
  private readonly seenByAssignmentAndRoll = new Map<string, string>();
  private readonly seenByAssignmentAndHash = new Map<
    string,
    { submissionId: string; rollNumber: string }
  >();

  check(
    input: SubmissionInput,
    resolvedRollNumber: string,
    sha256: string | null,
    rule: VerificationRules['duplicateDetection'],
  ): CheckResult {
    const label = 'Duplicate Detection';
    if (!rule.enabled) {
      return {
        ruleId: 'duplicateDetection',
        label,
        status: 'skipped',
        message: 'Rule disabled by operator',
      };
    }

    const normalizedRoll = resolvedRollNumber.trim().toUpperCase();
    const rollKey = `${input.assignmentId}::${normalizedRoll}`;
    const reasons: string[] = [];

    if (rule.checkDuplicateRollNumbers && normalizedRoll && normalizedRoll !== 'UNKNOWN') {
      const priorSubmission = this.seenByAssignmentAndRoll.get(rollKey);
      if (priorSubmission && priorSubmission !== input.submissionId) {
        reasons.push(
          `Duplicate upload for roll ${normalizedRoll} (prior submission ${priorSubmission})`,
        );
      } else {
        this.seenByAssignmentAndRoll.set(rollKey, input.submissionId);
      }
    }

    if (rule.checkDuplicateContentHash && sha256) {
      const hashKey = `${input.assignmentId}::${sha256}`;
      const priorHash = this.seenByAssignmentAndHash.get(hashKey);
      if (priorHash && priorHash.submissionId !== input.submissionId) {
        reasons.push(
          `Identical SHA-256 content already submitted by ${priorHash.rollNumber} (${priorHash.submissionId})`,
        );
      } else {
        this.seenByAssignmentAndHash.set(hashKey, {
          submissionId: input.submissionId,
          rollNumber: normalizedRoll || 'UNKNOWN',
        });
      }
    }

    if (reasons.length > 0) {
      return {
        ruleId: 'duplicateDetection',
        label,
        status: 'fail',
        message: reasons.join('; '),
        details: { sha256, rollNumber: normalizedRoll },
      };
    }

    return {
      ruleId: 'duplicateDetection',
      label,
      status: 'pass',
      message: sha256
        ? `Unique roll & content hash (${sha256.slice(0, 12)}...)`
        : 'No duplicate roll detected',
      details: { sha256 },
    };
  }
}
