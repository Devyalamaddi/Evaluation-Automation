// Renders interactive operator controls for configuring all six submission verification rules.
import type { VerificationRules } from '../../shared/types.js';

interface RuleConfigPanelProps {
  rules: VerificationRules;
  disabled: boolean;
  onChange: (next: VerificationRules) => void;
}

export function RuleConfigPanel({ rules, disabled, onChange }: RuleConfigPanelProps) {
  return (
    <div className="card">
      <h2>
        <span>Configurable Verification Rules</span>
      </h2>

      <div className="rule-box">
        <div className="rule-header">
          <label>
            <input
              type="checkbox"
              disabled={disabled}
              checked={rules.filePresence.enabled}
              onChange={(e) =>
                onChange({
                  ...rules,
                  filePresence: { ...rules.filePresence, enabled: e.target.checked },
                })
              }
            />{' '}
            1. File Uploaded / Missing
          </label>
        </div>
        <div className="checkbox-row">
          <label>
            <input
              type="checkbox"
              disabled={disabled || !rules.filePresence.enabled}
              checked={rules.filePresence.requireAttachment}
              onChange={(e) =>
                onChange({
                  ...rules,
                  filePresence: { ...rules.filePresence, requireAttachment: e.target.checked },
                })
              }
            />
            Fail submissions missing a downloaded attachment
          </label>
        </div>
      </div>

      <div className="rule-box">
        <div className="rule-header">
          <label>
            <input
              type="checkbox"
              disabled={disabled}
              checked={rules.fileFormat.enabled}
              onChange={(e) =>
                onChange({
                  ...rules,
                  fileFormat: { ...rules.fileFormat, enabled: e.target.checked },
                })
              }
            />{' '}
            2. File Format Validation
          </label>
        </div>
        <div className="field">
          <label>Allowed extensions (comma-separated)</label>
          <input
            type="text"
            className="mono"
            disabled={disabled || !rules.fileFormat.enabled}
            value={rules.fileFormat.allowedExtensions.join(', ')}
            onChange={(e) =>
              onChange({
                ...rules,
                fileFormat: {
                  ...rules.fileFormat,
                  allowedExtensions: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                },
              })
            }
          />
        </div>
        <div className="checkbox-row">
          <label>
            <input
              type="checkbox"
              disabled={disabled || !rules.fileFormat.enabled}
              checked={rules.fileFormat.verifyMagicBytes}
              onChange={(e) =>
                onChange({
                  ...rules,
                  fileFormat: { ...rules.fileFormat, verifyMagicBytes: e.target.checked },
                })
              }
            />
            Verify binary magic-byte signatures (%PDF-, PKZIP, UTF-8)
          </label>
        </div>
      </div>

      <div className="rule-box">
        <div className="rule-header">
          <label>
            <input
              type="checkbox"
              disabled={disabled}
              checked={rules.fileNaming.enabled}
              onChange={(e) =>
                onChange({
                  ...rules,
                  fileNaming: { ...rules.fileNaming, enabled: e.target.checked },
                })
              }
            />{' '}
            3. File Naming Convention
          </label>
        </div>
        <div className="field">
          <label>Filename regex pattern</label>
          <input
            type="text"
            className="mono"
            disabled={disabled || !rules.fileNaming.enabled}
            value={rules.fileNaming.pattern}
            onChange={(e) =>
              onChange({
                ...rules,
                fileNaming: { ...rules.fileNaming, pattern: e.target.value },
              })
            }
          />
        </div>
        <div className="checkbox-row">
          <label>
            <input
              type="checkbox"
              disabled={disabled || !rules.fileNaming.enabled}
              checked={rules.fileNaming.requireRollMatch}
              onChange={(e) =>
                onChange({
                  ...rules,
                  fileNaming: { ...rules.fileNaming, requireRollMatch: e.target.checked },
                })
              }
            />
            Require roll number in filename to match portal roll number
          </label>
        </div>
      </div>

      <div className="rule-box">
        <div className="rule-header">
          <label>
            <input
              type="checkbox"
              disabled={disabled}
              checked={rules.deadline.enabled}
              onChange={(e) =>
                onChange({
                  ...rules,
                  deadline: { ...rules.deadline, enabled: e.target.checked },
                })
              }
            />{' '}
            4. Submission Deadline Validation
          </label>
        </div>
        <div className="two-col">
          <div className="field">
            <label>Deadline (ISO-8601)</label>
            <input
              type="text"
              className="mono"
              data-testid="deadline-input"
              disabled={disabled || !rules.deadline.enabled}
              value={rules.deadline.dueAtIso}
              onChange={(e) =>
                onChange({
                  ...rules,
                  deadline: { ...rules.deadline, dueAtIso: e.target.value },
                })
              }
            />
          </div>
          <div className="field">
            <label>Grace Period (min)</label>
            <input
              type="number"
              min={0}
              disabled={disabled || !rules.deadline.enabled}
              value={rules.deadline.graceMinutes}
              onChange={(e) =>
                onChange({
                  ...rules,
                  deadline: { ...rules.deadline, graceMinutes: Number(e.target.value) || 0 },
                })
              }
            />
          </div>
        </div>
      </div>

      <div className="rule-box">
        <div className="rule-header">
          <label>
            <input
              type="checkbox"
              disabled={disabled}
              checked={rules.duplicateDetection.enabled}
              onChange={(e) =>
                onChange({
                  ...rules,
                  duplicateDetection: { ...rules.duplicateDetection, enabled: e.target.checked },
                })
              }
            />{' '}
            5. Duplicate Submission Detection
          </label>
        </div>
        <div className="checkbox-row">
          <label>
            <input
              type="checkbox"
              disabled={disabled || !rules.duplicateDetection.enabled}
              checked={rules.duplicateDetection.checkDuplicateRollNumbers}
              onChange={(e) =>
                onChange({
                  ...rules,
                  duplicateDetection: {
                    ...rules.duplicateDetection,
                    checkDuplicateRollNumbers: e.target.checked,
                  },
                })
              }
            />
            Flag duplicate roll-number uploads
          </label>
        </div>
        <div className="checkbox-row">
          <label>
            <input
              type="checkbox"
              disabled={disabled || !rules.duplicateDetection.enabled}
              checked={rules.duplicateDetection.checkDuplicateContentHash}
              onChange={(e) =>
                onChange({
                  ...rules,
                  duplicateDetection: {
                    ...rules.duplicateDetection,
                    checkDuplicateContentHash: e.target.checked,
                  },
                })
              }
            />
            Flag identical SHA-256 content across students
          </label>
        </div>
      </div>

      <div className="rule-box">
        <div className="rule-header">
          <label>
            <input
              type="checkbox"
              disabled={disabled}
              checked={rules.contentVerification.enabled}
              onChange={(e) =>
                onChange({
                  ...rules,
                  contentVerification: { ...rules.contentVerification, enabled: e.target.checked },
                })
              }
            />{' '}
            6. Content-Based Verification
          </label>
        </div>
        <div className="two-col">
          <div className="field">
            <label>Minimum Bytes</label>
            <input
              type="number"
              min={0}
              disabled={disabled || !rules.contentVerification.enabled}
              value={rules.contentVerification.minBytes}
              onChange={(e) =>
                onChange({
                  ...rules,
                  contentVerification: {
                    ...rules.contentVerification,
                    minBytes: Number(e.target.value) || 0,
                  },
                })
              }
            />
          </div>
          <div className="field">
            <label>Required Keywords (CSV)</label>
            <input
              type="text"
              disabled={disabled || !rules.contentVerification.enabled}
              value={rules.contentVerification.requiredKeywords.join(', ')}
              onChange={(e) =>
                onChange({
                  ...rules,
                  contentVerification: {
                    ...rules.contentVerification,
                    requiredKeywords: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                })
              }
            />
          </div>
        </div>
        <div className="field">
          <label>Disallowed Content Patterns (CSV)</label>
          <input
            type="text"
            className="mono"
            data-testid="forbidden-patterns-input"
            disabled={disabled || !rules.contentVerification.enabled}
            value={rules.contentVerification.forbiddenPatterns.join(', ')}
            onChange={(e) =>
              onChange({
                ...rules,
                contentVerification: {
                  ...rules.contentVerification,
                  forbiddenPatterns: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                },
              })
            }
          />
        </div>
      </div>
    </div>
  );
}
