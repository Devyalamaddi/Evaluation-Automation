# Automated Student Submission Verifier

A TypeScript browser-automation workflow built with **Playwright** and **Chromium** to authenticate into student portals, inspect submission records on operator demand, validate uploaded work against configurable verification rules, upload submitted files to Google Drive, and record student roll numbers and verification outcomes in spreadsheets.

## Capabilities

- **Operator-Triggered Execution**: Launch workflows on demand via the React dashboard button trigger (`POST /api/workflow/run` with real-time SSE logs) or via the CLI entrypoint (`npm run verify`).
- **Playwright & Chromium Browser Automation**: Authenticates into the Tutly student portal (`learn.tutly.in`), navigates assignment queues, downloads submitted files, and processes pending review records cleanly.
- **Configurable Verification Checks**:
  1. **File Presence** — detects missing vs. uploaded submission attachments.
  2. **File Format Validation** — checks allowed extensions, file size limits, and binary magic-byte signatures (`%PDF-`, `PKZIP`, PNG/JPEG, UTF-8 text).
  3. **File Naming Convention** — enforces configurable regex naming rules and validates filename roll numbers against portal records.
  4. **Submission Deadline Validation** — checks submission timestamps against configured ISO-8601 deadlines and grace periods.
  5. **Duplicate Submission Detection** — flags duplicate roll-number uploads and identical SHA-256 file hashes across students.
  6. **Content-Based Verification** — inspects text, PDF, and ZIP/DOCX submissions for minimum byte size, required keywords, disallowed patterns, and student roll-number inclusion.
- **Google Drive & Spreadsheet Reporting**:
  - Uploads downloaded submission files to Google Drive (via Service Account JSON or OAuth2 refresh token credentials) organized by assignment and student roll number.
  - Generates Excel (`.xlsx`) and CSV (`.csv`) reports containing student roll numbers, per-rule check outcomes, SHA-256 digests, and Google Drive links, with optional Google Sheets append support.

## Setup & Usage

1. Install dependencies and Playwright Chromium:
   ```bash
   npm install
   npx playwright install chromium
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
3. Build and start the operator dashboard:
   ```bash
   npm run build
   npm start
   ```
   Open `http://localhost:4321`, configure rules and integrations, and click **Run Verification Workflow**.
4. Or run directly from the CLI:
   ```bash
   npm run verify
   ```

## Tests

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
```
