export const MAX_PROOF_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_PROOF_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedProofMimeType = (typeof ALLOWED_PROOF_MIME_TYPES)[number];

const EXTENSION_BY_MIME: Record<AllowedProofMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface ProofValidationResult {
  valid: boolean;
  error?: string;
  mimeType?: AllowedProofMimeType;
}

/**
 * Inspects file magic bytes so renamed non-image files cannot bypass MIME checks.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): AllowedProofMimeType | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

async function readFileHeaderBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    return new Uint8Array(buffer);
  }
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read file'));
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(buffer);
}

export async function validateProofFile(file: File): Promise<ProofValidationResult> {
  if (!file || file.size <= 0) {
    return { valid: false, error: 'Selected file is empty.' };
  }

  if (file.size > MAX_PROOF_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: 'Image is too large. Maximum allowed file size is 10 MB.',
    };
  }

  if (!ALLOWED_PROOF_MIME_TYPES.includes(file.type as AllowedProofMimeType)) {
    return {
      valid: false,
      error: 'Unsupported file format. Please choose a JPEG, PNG, or WebP image.',
    };
  }

  const headerSlice = file.slice(0, 16);
  const headerBytes = await readFileHeaderBytes(headerSlice);
  const detected = detectImageMimeFromBytes(headerBytes);

  if (!detected || detected !== file.type) {
    return {
      valid: false,
      error: 'The file content does not match a valid JPEG, PNG, or WebP image.',
    };
  }

  return { valid: true, mimeType: detected };
}

export function buildSafeProofStoragePath(
  userId: string,
  occurrenceId: string,
  mimeType: AllowedProofMimeType,
  proofId: string = crypto.randomUUID()
): string {
  const ext = EXTENSION_BY_MIME[mimeType];
  return `${userId}/${occurrenceId}/${proofId}.${ext}`;
}
