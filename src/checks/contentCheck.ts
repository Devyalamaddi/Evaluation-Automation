// Extracts readable text from submissions and checks byte length, keywords, forbidden patterns, and roll inclusion.
import path from 'node:path';
import AdmZip from 'adm-zip';
import { CheckResult, SubmissionInput, VerificationRules } from '../shared/types.js';

export function extractInspectableText(fileName: string, buffer: Buffer): string {
  const ext = path.extname(fileName).toLowerCase();

  if (ext === '.zip' || ext === '.docx') {
    try {
      const zip = new AdmZip(buffer);
      const entries = zip.getEntries();
      const parts: string[] = [];

      for (const entry of entries) {
        if (entry.isDirectory) continue;
        parts.push(entry.entryName);
        if (ext === '.docx' && entry.entryName === 'word/document.xml') {
          const xml = entry.getData().toString('utf8');
          parts.push(xml.replace(/<[^>]+>/g, ' '));
        } else if (parts.length < 30 && /\.(txt|md|py|ts|js|json|csv|html)$/i.test(entry.entryName)) {
          parts.push(entry.getData().toString('utf8').slice(0, 4000));
        }
      }
      return parts.join('\n').replace(/\s+/g, ' ').trim();
    } catch {
      return '';
    }
  }

  if (ext === '.pdf') {
    const raw = buffer.toString('latin1');
    const matches = raw.match(/\(([^()]{2,200})\)/g) ?? [];
    const literalText = matches
      .map((token) => token.slice(1, -1))
      .join(' ')
      .replace(/[^\x20-\x7E]+/g, ' ');
    const fallbackAscii = raw.replace(/[^\x20-\x7E\n]+/g, ' ');
    const chosen = literalText.trim().length >= 10 ? literalText : fallbackAscii;
    return chosen.replace(/\s+/g, ' ').trim();
  }

  return buffer.toString('utf8').replace(/\s+/g, ' ').trim();
}

export function checkContent(
  input: SubmissionInput,
  buffer: Buffer | null,
  resolvedRollNumber: string,
  rule: VerificationRules['contentVerification'],
): CheckResult {
  const label = 'Content Verification';
  if (!rule.enabled) {
    return {
      ruleId: 'contentVerification',
      label,
      status: 'skipped',
      message: 'Rule disabled by operator',
    };
  }

  if (!input.fileName || !buffer) {
    return {
      ruleId: 'contentVerification',
      label,
      status: 'fail',
      message: 'Cannot verify content without an uploaded file',
    };
  }

  if (buffer.length < rule.minBytes) {
    return {
      ruleId: 'contentVerification',
      label,
      status: 'fail',
      message: `File content too small (${buffer.length} bytes < minimum ${rule.minBytes} bytes)`,
      details: { sizeBytes: buffer.length, minBytes: rule.minBytes },
    };
  }

  const extracted = extractInspectableText(input.fileName, buffer);
  if (extracted.length === 0) {
    return {
      ruleId: 'contentVerification',
      label,
      status: 'fail',
      message: 'File appears unreadable or contains no extractable content',
    };
  }

  const lower = extracted.toLowerCase();
  const missingKeywords = rule.requiredKeywords.filter(
    (kw) => kw.trim().length > 0 && !lower.includes(kw.trim().toLowerCase()),
  );
  if (missingKeywords.length > 0) {
    return {
      ruleId: 'contentVerification',
      label,
      status: 'fail',
      message: `Missing required content keywords: ${missingKeywords.join(', ')}`,
      details: { missingKeywords },
    };
  }

  const hitForbidden = rule.forbiddenPatterns.filter(
    (pat) => pat.trim().length > 0 && lower.includes(pat.trim().toLowerCase()),
  );
  if (hitForbidden.length > 0) {
    return {
      ruleId: 'contentVerification',
      label,
      status: 'fail',
      message: `Detected disallowed content pattern: ${hitForbidden.join(', ')}`,
      details: { hitForbidden },
    };
  }

  if (
    rule.requireRollNumberInContent &&
    resolvedRollNumber &&
    resolvedRollNumber !== 'UNKNOWN' &&
    !lower.includes(resolvedRollNumber.toLowerCase())
  ) {
    return {
      ruleId: 'contentVerification',
      label,
      status: 'fail',
      message: `Student roll number "${resolvedRollNumber}" not found inside submission content`,
    };
  }

  return {
    ruleId: 'contentVerification',
    label,
    status: 'pass',
    message: `Verified readable content (${extracted.length} chars inspected)`,
    details: { inspectedChars: extracted.length },
  };
}
