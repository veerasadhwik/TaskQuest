import { describe, expect, it } from 'vitest';
import {
  MAX_PROOF_FILE_SIZE_BYTES,
  buildSafeProofStoragePath,
  detectImageMimeFromBytes,
  validateProofFile,
} from '../../src/utils/proofValidation';

function makePngBytes(): Uint8Array {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
}

function makeJpegBytes(): Uint8Array {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
}

function makeWebpBytes(): Uint8Array {
  // RIFF....WEBP
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
}

describe('Photo proof validation', () => {
  it('detects valid JPEG, PNG, and WebP magic bytes and rejects non-images', () => {
    expect(detectImageMimeFromBytes(makeJpegBytes())).toBe('image/jpeg');
    expect(detectImageMimeFromBytes(makePngBytes())).toBe('image/png');
    expect(detectImageMimeFromBytes(makeWebpBytes())).toBe('image/webp');
    expect(detectImageMimeFromBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
  });

  it('rejects unsupported MIME types, spoofed extensions, empty files, and > 10 MB files', async () => {
    const emptyFile = new File([], 'empty.png', { type: 'image/png' });
    expect((await validateProofFile(emptyFile)).valid).toBe(false);

    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'doc.pdf', {
      type: 'application/pdf',
    });
    expect((await validateProofFile(pdfFile)).valid).toBe(false);

    // Spoofed text file pretending to be image/jpeg
    const spoofed = new File([new TextEncoder().encode('not really an image')], 'fake.jpg', {
      type: 'image/jpeg',
    });
    const spoofRes = await validateProofFile(spoofed);
    expect(spoofRes.valid).toBe(false);
    expect(spoofRes.error).toMatch(/does not match/i);

    // Oversized file > 10 MB
    const bigBlob = new Blob([new Uint8Array(MAX_PROOF_FILE_SIZE_BYTES + 1)]);
    const bigFile = new File([bigBlob], 'huge.png', { type: 'image/png' });
    const bigRes = await validateProofFile(bigFile);
    expect(bigRes.valid).toBe(false);
    expect(bigRes.error).toMatch(/10 MB/i);
  });

  it('accepts valid PNG image and builds owner-scoped storage path', async () => {
    const validPng = new File([makePngBytes()], 'proof.png', { type: 'image/png' });
    const res = await validateProofFile(validPng);
    expect(res).toEqual({ valid: true, mimeType: 'image/png' });

    const path = buildSafeProofStoragePath('user-123', 'occ-456', 'image/png', 'proof-789');
    expect(path).toBe('user-123/occ-456/proof-789.png');
  });
});
