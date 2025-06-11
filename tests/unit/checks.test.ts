// Unit tests validating all six configurable student submission verification rules.
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { VerificationEngine } from '../../src/checks/engine.js';
import { createDefaultRules } from '../../src/shared/defaults.js';
import type { SubmissionInput } from '../../src/shared/types.js';

function makeValidZip(text: string): Buffer {
  const zip = new AdmZip();
  zip.addFile('solution.ts', Buffer.from(text, 'utf8'));
  return zip.toBuffer();
}

function makeBaseInput(overrides: Partial<SubmissionInput> = {}): SubmissionInput {
  return {
    submissionId: 'sub-1',
    assignmentId: 'asg-1',
    assignmentTitle: 'Lab 1',
    studentName: 'Aarav Sharma',
    rollNumber: '22CS101',
    submittedAtIso: '2025-06-01T12:00:00.000Z',
    fileName: '22CS101_Lab1.txt',
    localFilePath: null,
    fileBuffer: Buffer.from(
      'Student Roll: 22CS101. Complete technical architecture and verification analysis.',
      'utf8',
    ),
    ...overrides,
  };
}

describe('VerificationEngine (6 configurable checks)', () => {
  it('passes valid text, PDF, and ZIP submissions', async () => {
    const engine = new VerificationEngine();
    const rules = createDefaultRules();
    rules.deadline.dueAtIso = '2025-06-05T12:00:00.000Z';

    const txtResult = await engine.verifySubmission(makeBaseInput(), rules);
    expect(txtResult.overallStatus).toBe('verified');
    expect(txtResult.checks.every((c) => c.status === 'pass')).toBe(true);

    const pdfResult = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-2',
        rollNumber: '22CS102',
        fileName: '22CS102_Lab1.pdf',
        fileBuffer: Buffer.from(
          '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\nBT (22CS102 valid architecture report content with verification details) Tj ET\n%%EOF\n',
          'latin1',
        ),
      }),
      rules,
    );
    expect(pdfResult.overallStatus).toBe('verified');

    const zipResult = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-3',
        rollNumber: '22CS103',
        fileName: '22CS103_Lab1.zip',
        fileBuffer: makeValidZip('export const roll = "22CS103"; export const ok = true; // architecture notes'),
      }),
      rules,
    );
    expect(zipResult.overallStatus).toBe('verified');
  });

  it('fails missing file attachments', async () => {
    const engine = new VerificationEngine();
    const rules = createDefaultRules();

    const result = await engine.verifySubmission(
      makeBaseInput({ fileName: null, fileBuffer: null }),
      rules,
    );

    expect(result.overallStatus).toBe('failed');
    expect(result.checks.find((c) => c.ruleId === 'filePresence')?.status).toBe('fail');
  });

  it('fails disallowed extensions and spoofed magic bytes', async () => {
    const engine = new VerificationEngine();
    const rules = createDefaultRules();

    const spoofedPdf = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-spoof',
        fileName: '22CS101_Lab1.pdf',
        fileBuffer: Buffer.from('Plain text falsely renamed to .pdf without header signature', 'utf8'),
      }),
      rules,
    );
    expect(spoofedPdf.checks.find((c) => c.ruleId === 'fileFormat')?.status).toBe('fail');

    const badExt = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-exe',
        rollNumber: '22CS109',
        fileName: '22CS109_Lab1.exe',
        fileBuffer: Buffer.from('MZ executable bytes padded out to exceed minimum length requirement'),
      }),
      rules,
    );
    expect(badExt.checks.find((c) => c.ruleId === 'fileFormat')?.status).toBe('fail');
  });

  it('validates file naming convention and roll number match', async () => {
    const engine = new VerificationEngine();
    const rules = createDefaultRules();

    const badPattern = await engine.verifySubmission(
      makeBaseInput({ fileName: 'final_report.txt' }),
      rules,
    );
    expect(badPattern.checks.find((c) => c.ruleId === 'fileNaming')?.status).toBe('fail');

    const rollMismatch = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-mismatch',
        rollNumber: '22CS101',
        fileName: '22CS999_Lab1.txt',
      }),
      rules,
    );
    expect(rollMismatch.checks.find((c) => c.ruleId === 'fileNaming')?.status).toBe('fail');
  });

  it('flags grace period submissions and fails past-deadline submissions', async () => {
    const engine = new VerificationEngine();
    const rules = createDefaultRules();
    rules.deadline.dueAtIso = '2025-06-01T12:00:00.000Z';
    rules.deadline.graceMinutes = 15;

    const grace = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-grace',
        rollNumber: '22CS110',
        fileName: '22CS110_Lab1.txt',
        submittedAtIso: '2025-06-01T12:10:00.000Z',
      }),
      rules,
    );
    expect(grace.overallStatus).toBe('flagged');
    expect(grace.checks.find((c) => c.ruleId === 'deadline')?.status).toBe('warning');

    const late = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-late',
        rollNumber: '22CS111',
        fileName: '22CS111_Lab1.txt',
        submittedAtIso: '2025-06-01T13:00:00.000Z',
        fileBuffer: Buffer.from(
          'Unique late submission content exceeding 64 bytes for testing deadline validation.',
          'utf8',
        ),
      }),
      rules,
    );
    expect(late.overallStatus).toBe('failed');
    expect(late.checks.find((c) => c.ruleId === 'deadline')?.status).toBe('fail');
  });

  it('detects duplicate roll numbers and duplicate SHA-256 content hashes', async () => {
    const engine = new VerificationEngine();
    const rules = createDefaultRules();
    const sharedContent = Buffer.from(
      'Shared laboratory assignment solution content used to test SHA-256 deduplication.',
      'utf8',
    );

    const first = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-a',
        rollNumber: '22CS101',
        fileName: '22CS101_Lab1.txt',
        fileBuffer: sharedContent,
      }),
      rules,
    );
    expect(first.overallStatus).toBe('verified');

    const dupRoll = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-b',
        rollNumber: '22CS101',
        fileName: '22CS101_Lab1_v2.txt',
        fileBuffer: Buffer.from(
          'Different content uploaded a second time by the same student roll number 22CS101.',
          'utf8',
        ),
      }),
      rules,
    );
    expect(dupRoll.checks.find((c) => c.ruleId === 'duplicateDetection')?.status).toBe('fail');

    const dupHash = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-c',
        rollNumber: '22CS102',
        fileName: '22CS102_Lab1.txt',
        fileBuffer: sharedContent,
      }),
      rules,
    );
    expect(dupHash.checks.find((c) => c.ruleId === 'duplicateDetection')?.status).toBe('fail');
  });

  it('validates content keywords, disallowed patterns, and roll inclusion', async () => {
    const engine = new VerificationEngine();
    const rules = createDefaultRules();
    rules.contentVerification.requiredKeywords = ['architecture', 'complexity'];
    rules.contentVerification.forbiddenPatterns = ['INCOMPLETE_DRAFT'];
    rules.contentVerification.requireRollNumberInContent = true;

    const missingKeyword = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-kw',
        fileBuffer: Buffer.from(
          '22CS101 short architecture writeup missing the second required technical term.',
          'utf8',
        ),
      }),
      rules,
    );
    expect(missingKeyword.checks.find((c) => c.ruleId === 'contentVerification')?.status).toBe('fail');

    const forbidden = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-forbid',
        rollNumber: '22CS202',
        fileName: '22CS202_Lab1.txt',
        fileBuffer: Buffer.from(
          '22CS202 architecture complexity report containing INCOMPLETE_DRAFT marker text.',
          'utf8',
        ),
      }),
      rules,
    );
    expect(forbidden.checks.find((c) => c.ruleId === 'contentVerification')?.status).toBe('fail');

    const validContent = await engine.verifySubmission(
      makeBaseInput({
        submissionId: 'sub-valid',
        rollNumber: '22CS203',
        fileName: '22CS203_Lab1.txt',
        fileBuffer: Buffer.from(
          '22CS203 complete technical architecture and time complexity evaluation report.',
          'utf8',
        ),
      }),
      rules,
    );
    expect(validContent.checks.find((c) => c.ruleId === 'contentVerification')?.status).toBe('pass');
  });
});
