// Evaluates submission timestamps against the configured ISO-8601 deadline and grace window.
import { CheckResult, SubmissionInput, VerificationRules } from '../shared/types.js';

export function checkDeadline(
  input: SubmissionInput,
  rule: VerificationRules['deadline'],
): CheckResult {
  const label = 'Submission Deadline';
  if (!rule.enabled) {
    return { ruleId: 'deadline', label, status: 'skipped', message: 'Rule disabled by operator' };
  }

  if (!rule.dueAtIso.trim()) {
    return {
      ruleId: 'deadline',
      label,
      status: 'skipped',
      message: 'No deadline configured by operator',
    };
  }

  if (!input.submittedAtIso) {
    return {
      ruleId: 'deadline',
      label,
      status: 'warning',
      message: 'Submission timestamp unavailable on portal record',
    };
  }

  const submittedMs = Date.parse(input.submittedAtIso);
  const dueMs = Date.parse(rule.dueAtIso);

  if (Number.isNaN(submittedMs) || Number.isNaN(dueMs)) {
    return {
      ruleId: 'deadline',
      label,
      status: 'warning',
      message: `Unable to parse timestamps (submitted="${input.submittedAtIso}", due="${rule.dueAtIso}")`,
    };
  }

  const diffMinutes = (submittedMs - dueMs) / 60_000;
  if (diffMinutes <= 0) {
    return {
      ruleId: 'deadline',
      label,
      status: 'pass',
      message: `Submitted on time (${Math.abs(diffMinutes).toFixed(1)} min before deadline)`,
      details: { submittedAtIso: input.submittedAtIso, dueAtIso: rule.dueAtIso },
    };
  }

  if (diffMinutes <= rule.graceMinutes) {
    return {
      ruleId: 'deadline',
      label,
      status: rule.treatGraceAsWarning ? 'warning' : 'pass',
      message: `Submitted within ${rule.graceMinutes}m grace period (+${diffMinutes.toFixed(1)} min)`,
      details: { minutesLate: Number(diffMinutes.toFixed(2)), graceMinutes: rule.graceMinutes },
    };
  }

  return {
    ruleId: 'deadline',
    label,
    status: 'fail',
    message: `Submitted ${diffMinutes.toFixed(1)} min after deadline (${rule.dueAtIso})`,
    details: { minutesLate: Number(diffMinutes.toFixed(2)), dueAtIso: rule.dueAtIso },
  };
}
