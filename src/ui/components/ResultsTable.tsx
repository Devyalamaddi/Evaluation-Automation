// Displays verified student roll numbers, per-rule check badges, and Google Drive upload links.
import type { SubmissionRecord } from '../../shared/types.js';

interface ResultsTableProps {
  results: SubmissionRecord[];
}

export function ResultsTable({ results }: ResultsTableProps) {
  if (results.length === 0) {
    return (
      <p style={{ color: 'var(--muted)', margin: 0, fontSize: '0.9rem' }}>
        No submission records processed yet. Click <strong>Run Verification Workflow</strong> to
        start Playwright inspection.
      </p>
    );
  }

  return (
    <div className="table-wrap">
      <table data-testid="results-table">
        <thead>
          <tr>
            <th>Roll Number</th>
            <th>Student</th>
            <th>File</th>
            <th>Overall</th>
            <th>Verification Checks</th>
            <th>Drive Upload</th>
          </tr>
        </thead>
        <tbody>
          {results.map((record) => (
            <tr key={record.submissionId} data-testid={`result-row-${record.submissionId}`}>
              <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                {record.rollNumber}
              </td>
              <td>
                <div>{record.studentName}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                  {record.assignmentTitle}
                </div>
              </td>
              <td>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                  {record.fileName ?? '(missing)'}
                </div>
                {record.sha256 && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
                    sha256: {record.sha256.slice(0, 12)}
                  </div>
                )}
              </td>
              <td>
                <span className={`status-pill status-${record.overallStatus}`}>
                  {record.overallStatus}
                </span>
              </td>
              <td>
                <div className="check-badges">
                  {record.checks.map((check) => (
                    <span
                      key={check.ruleId}
                      title={check.message}
                      className={`check-chip status-${check.status}`}
                    >
                      {check.label}: {check.status}
                    </span>
                  ))}
                </div>
                {record.checks
                  .filter((c) => c.status === 'fail' || c.status === 'warning')
                  .map((issue) => (
                    <div
                      key={issue.ruleId}
                      style={{ fontSize: '0.76rem', color: '#fca5a5', marginTop: 4 }}
                    >
                      {issue.label}: {issue.message}
                    </div>
                  ))}
              </td>
              <td>
                {record.driveUpload ? (
                  <a
                    href={record.driveUpload.webViewLink}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--accent)', fontSize: '0.8rem' }}
                  >
                    {record.driveUpload.folderPath}
                  </a>
                ) : (
                  <span style={{ color: 'var(--muted)', fontSize: '0.78rem' }}>—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
