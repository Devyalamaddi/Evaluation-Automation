// Validates submitted file extensions, size bounds, and binary magic-byte signatures.
import path from 'node:path';
import { CheckResult, SubmissionInput, VerificationRules } from '../shared/types.js';

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.java',
  '.cpp',
  '.c',
  '.h',
  '.html',
  '.css',
  '.sql',
]);

function matchesMagicBytes(ext: string, buffer: Buffer): { valid: boolean; detected: string } {
  if (buffer.length === 0) {
    return { valid: false, detected: 'empty' };
  }

  if (ext === '.pdf') {
    const header = buffer.subarray(0, 5).toString('ascii');
    return { valid: header === '%PDF-', detected: header };
  }

  if (ext === '.zip' || ext === '.docx' || ext === '.xlsx' || ext === '.pptx') {
    const sig = buffer.subarray(0, 4);
    const isPkZip =
      sig.length >= 4 &&
      sig[0] === 0x50 &&
      sig[1] === 0x4b &&
      ((sig[2] === 0x03 && sig[3] === 0x04) || (sig[2] === 0x05 && sig[3] === 0x06));
    return { valid: isPkZip, detected: isPkZip ? 'PKZIP' : sig.toString('hex') };
  }

  if (ext === '.png') {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const valid = buffer.subarray(0, 8).equals(pngSig);
    return { valid, detected: valid ? 'PNG' : buffer.subarray(0, 8).toString('hex') };
  }

  if (ext === '.jpg' || ext === '.jpeg') {
    const valid = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    return { valid, detected: valid ? 'JPEG' : buffer.subarray(0, 3).toString('hex') };
  }

  if (TEXT_EXTENSIONS.has(ext)) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    const hasNullBytes = sample.includes(0x00);
    return { valid: !hasNullBytes, detected: hasNullBytes ? 'binary-with-null' : 'utf8-text' };
  }

  return { valid: true, detected: 'unchecked-extension' };
}

export function checkFileFormat(
  input: SubmissionInput,
  buffer: Buffer | null,
  rule: VerificationRules['fileFormat'],
): CheckResult {
  const label = 'File Format';
  if (!rule.enabled) {
    return { ruleId: 'fileFormat', label, status: 'skipped', message: 'Rule disabled by operator' };
  }

  if (!input.fileName || !buffer) {
    return {
      ruleId: 'fileFormat',
      label,
      status: 'fail',
      message: 'Cannot validate format without an uploaded file',
    };
  }

  const ext = path.extname(input.fileName).toLowerCase();
  const normalizedAllowed = rule.allowedExtensions.map((item) =>
    item.startsWith('.') ? item.toLowerCase() : `.${item.toLowerCase()}`,
  );

  if (!normalizedAllowed.includes(ext)) {
    return {
      ruleId: 'fileFormat',
      label,
      status: 'fail',
      message: `Disallowed extension "${ext || '(none)'}". Allowed: ${normalizedAllowed.join(', ')}`,
      details: { extension: ext, allowedExtensions: normalizedAllowed },
    };
  }

  if (buffer.length > rule.maxFileSizeBytes) {
    return {
      ruleId: 'fileFormat',
      label,
      status: 'fail',
      message: `File size (${buffer.length} bytes) exceeds limit (${rule.maxFileSizeBytes} bytes)`,
      details: { sizeBytes: buffer.length, maxFileSizeBytes: rule.maxFileSizeBytes },
    };
  }

  if (rule.verifyMagicBytes) {
    const signature = matchesMagicBytes(ext, buffer);
    if (!signature.valid) {
      return {
        ruleId: 'fileFormat',
        label,
        status: 'fail',
        message: `File signature mismatch for ${ext} (detected ${signature.detected})`,
        details: { extension: ext, detectedSignature: signature.detected },
      };
    }
  }

  return {
    ruleId: 'fileFormat',
    label,
    status: 'pass',
    message: `Validated ${ext} (${buffer.length} bytes)`,
    details: { extension: ext, sizeBytes: buffer.length },
  };
}
