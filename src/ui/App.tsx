// Main React dashboard providing operator-triggered Playwright workflow execution, live SSE progress, and report downloads.
import { useEffect, useState } from 'react';
import { createDefaultWorkflowRequest } from '../shared/defaults.js';
import type { WorkflowRunRequest, WorkflowRunState } from '../shared/types.js';
import { ResultsTable } from './components/ResultsTable.js';
import { RuleConfigPanel } from './components/RuleConfigPanel.js';

const INITIAL_STATE: WorkflowRunState = {
  runId: 'idle',
  status: 'idle',
  triggerSource: 'ui-button',
  startedAtIso: null,
  completedAtIso: null,
  progress: {
    totalAssignments: 0,
    processedAssignments: 0,
    totalSubmissions: 0,
    processedSubmissions: 0,
    verifiedCount: 0,
    flaggedCount: 0,
    failedCount: 0,
    uploadedCount: 0,
  },
  logs: [],
  results: [],
  reportPaths: {},
};

export default function App() {
  const [config, setConfig] = useState<WorkflowRunRequest>(createDefaultWorkflowRequest);
  const [runState, setRunState] = useState<WorkflowRunState>(INITIAL_STATE);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [envFlags, setEnvFlags] = useState({
    hasPortalCredentials: false,
    hasGoogleCredentials: false,
  });

  useEffect(() => {
    void fetch('/api/config/defaults')
      .then((res) => res.json())
      .then((data: { defaults: WorkflowRunRequest; envConfigured: typeof envFlags }) => {
        if (data.defaults) {
          setConfig(data.defaults);
        }
        if (data.envConfigured) {
          setEnvFlags(data.envConfigured);
        }
      })
      .catch(() => undefined);

    const eventSource = new EventSource('/api/workflow/events');
    eventSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as
          | { type: 'snapshot'; state: WorkflowRunState }
          | { type: 'log'; entry: WorkflowRunState['logs'][number] }
          | { type: 'progress'; progress: WorkflowRunState['progress'] }
          | { type: 'record'; record: WorkflowRunState['results'][number] };

        if (payload.type === 'snapshot') {
          setRunState(payload.state);
        } else if (payload.type === 'log') {
          setRunState((prev) => ({ ...prev, logs: [...prev.logs, payload.entry] }));
        } else if (payload.type === 'progress') {
          setRunState((prev) => ({ ...prev, progress: payload.progress }));
        } else if (payload.type === 'record') {
          setRunState((prev) => ({ ...prev, results: [...prev.results, payload.record] }));
        }
      } catch {
        return;
      }
    };

    return () => {
      eventSource.close();
    };
  }, []);

  const isRunning = runState.status === 'running';

  async function handleTriggerWorkflow() {
    setSubmitError(null);
    try {
      const response = await fetch('/api/workflow/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...config, triggerSource: 'ui-button' }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Failed to trigger workflow (HTTP ${response.status})`);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleCancelWorkflow() {
    await fetch('/api/workflow/cancel', { method: 'POST' });
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <h1>Tutly Workflow Verifier</h1>
          <p>
            Operator-triggered Playwright &amp; Chromium verification with configurable validation
            rules, Google Drive uploads, and spreadsheet reporting
          </p>
        </div>
        <div className="topbar-actions">
          <span data-testid="workflow-status" className={`status-pill status-${runState.status}`}>
            {runState.status}
          </span>
          {isRunning && (
            <button
              type="button"
              className="btn btn-danger"
              data-testid="cancel-workflow-btn"
              onClick={handleCancelWorkflow}
            >
              Cancel Run
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            data-testid="trigger-workflow-btn"
            disabled={isRunning}
            onClick={handleTriggerWorkflow}
          >
            {isRunning ? 'Running Playwright...' : 'Run Verification Workflow'}
          </button>
        </div>
      </header>

      {submitError && (
        <div className="error-banner" role="alert">
          {submitError}
        </div>
      )}

      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Submissions Checked</div>
          <div className="kpi-value" data-testid="kpi-total">
            {runState.progress.processedSubmissions}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Verified</div>
          <div className="kpi-value" style={{ color: 'var(--green)' }} data-testid="kpi-verified">
            {runState.progress.verifiedCount}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Flagged</div>
          <div className="kpi-value" style={{ color: 'var(--amber)' }} data-testid="kpi-flagged">
            {runState.progress.flaggedCount}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Failed</div>
          <div className="kpi-value" style={{ color: 'var(--red)' }} data-testid="kpi-failed">
            {runState.progress.failedCount}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Drive Uploads</div>
          <div className="kpi-value" style={{ color: 'var(--accent)' }} data-testid="kpi-uploads">
            {runState.progress.uploadedCount}
          </div>
        </div>
      </section>

      <div className="layout-grid">
        <div className="stack">
          <div className="card">
            <h2>Portal Authentication &amp; Browser</h2>
            <div className="field">
              <label>Portal URL</label>
              <input
                type="text"
                className="mono"
                data-testid="portal-url-input"
                disabled={isRunning}
                value={config.portal.baseUrl}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    portal: { ...prev.portal, baseUrl: e.target.value },
                  }))
                }
              />
            </div>
            <div className="two-col">
              <div className="field">
                <label>Operator Email</label>
                <input
                  type="text"
                  data-testid="portal-email-input"
                  disabled={isRunning}
                  placeholder={envFlags.hasPortalCredentials ? 'Loaded from .env' : 'Enter email'}
                  value={config.portal.email}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      portal: { ...prev.portal, email: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Operator Password</label>
                <input
                  type="password"
                  data-testid="portal-password-input"
                  disabled={isRunning}
                  placeholder={envFlags.hasPortalCredentials ? 'Loaded from .env' : 'Enter password'}
                  value={config.portal.password}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      portal: { ...prev.portal, password: e.target.value },
                    }))
                  }
                />
              </div>
            </div>
            <div className="checkbox-row">
              <label>
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={config.portal.headless}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      portal: { ...prev.portal, headless: e.target.checked },
                    }))
                  }
                />
                Run Chromium in headless mode
              </label>
            </div>
            <div className="checkbox-row">
              <label>
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={config.portal.applyPortalActions}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      portal: { ...prev.portal, applyPortalActions: e.target.checked },
                    }))
                  }
                />
                Apply score updates back to portal
              </label>
            </div>
          </div>

          <div className="card">
            <h2>Integrations</h2>
            <div className="rule-box">
              <div className="rule-header">
                <label>
                  <input
                    type="checkbox"
                    data-testid="drive-enabled-toggle"
                    disabled={isRunning}
                    checked={config.integrations.googleDrive.enabled}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        integrations: {
                          ...prev.integrations,
                          googleDrive: {
                            ...prev.integrations.googleDrive,
                            enabled: e.target.checked,
                          },
                        },
                      }))
                    }
                  />{' '}
                  Google Drive Upload
                </label>
                <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                  {envFlags.hasGoogleCredentials ? 'Credentials Ready' : 'Configure .env'}
                </span>
              </div>
              <div className="field">
                <label>Target Folder ID (optional)</label>
                <input
                  type="text"
                  className="mono"
                  disabled={isRunning || !config.integrations.googleDrive.enabled}
                  value={config.integrations.googleDrive.folderId}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      integrations: {
                        ...prev.integrations,
                        googleDrive: {
                          ...prev.integrations.googleDrive,
                          folderId: e.target.value,
                        },
                      },
                    }))
                  }
                />
              </div>
              <div className="checkbox-row">
                <label>
                  <input
                    type="checkbox"
                    disabled={isRunning || !config.integrations.googleDrive.enabled}
                    checked={config.integrations.googleDrive.createRollSubfolders}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        integrations: {
                          ...prev.integrations,
                          googleDrive: {
                            ...prev.integrations.googleDrive,
                            createRollSubfolders: e.target.checked,
                          },
                        },
                      }))
                    }
                  />
                  Organize uploads into student roll-number subfolders
                </label>
              </div>
            </div>

            <div className="rule-box">
              <div className="rule-header">
                <label>
                  <input
                    type="checkbox"
                    disabled={isRunning}
                    checked={config.integrations.spreadsheet.enabled}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        integrations: {
                          ...prev.integrations,
                          spreadsheet: {
                            ...prev.integrations.spreadsheet,
                            enabled: e.target.checked,
                          },
                        },
                      }))
                    }
                  />{' '}
                  Spreadsheet Reporting
                </label>
              </div>
              <div className="two-col">
                <div className="field">
                  <label>Export Format</label>
                  <select
                    disabled={isRunning || !config.integrations.spreadsheet.enabled}
                    value={config.integrations.spreadsheet.format}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        integrations: {
                          ...prev.integrations,
                          spreadsheet: {
                            ...prev.integrations.spreadsheet,
                            format: e.target.value as 'xlsx' | 'csv' | 'both',
                          },
                        },
                      }))
                    }
                  >
                    <option value="both">Excel (.xlsx) + CSV</option>
                    <option value="xlsx">Excel (.xlsx) only</option>
                    <option value="csv">CSV only</option>
                  </select>
                </div>
                <div className="field">
                  <label>Google Sheets ID (optional)</label>
                  <input
                    type="text"
                    className="mono"
                    disabled={isRunning || !config.integrations.spreadsheet.enabled}
                    value={config.integrations.spreadsheet.googleSheetsId}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        integrations: {
                          ...prev.integrations,
                          spreadsheet: {
                            ...prev.integrations.spreadsheet,
                            googleSheetsId: e.target.value,
                          },
                        },
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          <RuleConfigPanel
            rules={config.rules}
            disabled={isRunning}
            onChange={(rules) => setConfig((prev) => ({ ...prev, rules }))}
          />
        </div>

        <div className="stack">
          <div className="card">
            <h2>
              <span>Execution Logs</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--muted)', fontWeight: 400 }}>
                Run ID: {runState.runId}
              </span>
            </h2>
            <div className="log-console" data-testid="log-console">
              {runState.logs.length === 0 ? (
                <div style={{ color: 'var(--muted)' }}>
                  Waiting for manual button trigger...
                </div>
              ) : (
                runState.logs.map((entry, index) => (
                  <div key={`${entry.timestampIso}-${index}`} className="log-line">
                    <span className="log-time">{entry.timestampIso.slice(11, 19)}</span>
                    <span className={`log-${entry.level}`}>{entry.message}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card">
            <h2>Verification Results &amp; Roll Number Report</h2>
            {(runState.reportPaths.xlsxPath || runState.reportPaths.csvPath) && (
              <div className="exports-bar">
                {runState.reportPaths.xlsxPath && (
                  <a
                    className="btn"
                    data-testid="download-xlsx-btn"
                    href={`/api/reports/${runState.runId}/xlsx`}
                  >
                    Download Excel Report (.xlsx)
                  </a>
                )}
                {runState.reportPaths.csvPath && (
                  <a
                    className="btn"
                    data-testid="download-csv-btn"
                    href={`/api/reports/${runState.runId}/csv`}
                  >
                    Download CSV Report (.csv)
                  </a>
                )}
              </div>
            )}
            <ResultsTable results={runState.results} />
          </div>
        </div>
      </div>
    </div>
  );
}
