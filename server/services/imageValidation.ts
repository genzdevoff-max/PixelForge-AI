import type { AllowedImageMimeType } from '../config.ts';

export interface ValidatedImageInfo {
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  widthPx: number | null;
  heightPx: number | null;
}

function detectMimeFromMagicBytes(buffer: Buffer): AllowedImageMimeType | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

function extractPngDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 24) return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width > 0 && height > 0) return { width, height };
  return null;
}

function extractJpegDimensions(buffer: Buffer): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker >= 0xc0 && marker <= 0xc3) {
      const height = buffer.readUInt16BE(offset + 5);
      const width = buffer.readUInt16BE(offset + 7);
      if (width > 0 && height > 0) return { width, height };
      return null;
    }
    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (segmentLength < 2) break;
    offset += 2 + segmentLength;
  }
  return null;
}

function extractWebpDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 30) return null;
  const chunkHeader = buffer.subarray(12, 16).toString('ascii');

  if (chunkHeader === 'VP8X' && buffer.length >= 30) {
    const width = 1 + buffer.readUIntLE(24, 3);
    const height = 1 + buffer.readUIntLE(27, 3);
    if (width > 0 && height > 0) return { width, height };
  }

  if (chunkHeader === 'VP8 ' && buffer.length >= 30) {
    const width = buffer.readUInt16LE(26) & 0x3fff;
    const height = buffer.readUInt16LE(28) & 0x3fff;
    if (width > 0 && height > 0) return { width, height };
  }

  if (chunkHeader === 'VP8L' && buffer.length >= 25) {
    const bits = buffer.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    if (width > 0 && height > 0) return { width, height };
  }

  return null;
}

export function validateUploadedImage(
  buffer: Buffer,
  declaredMime: string,
  maxSizeBytes: number
): { ok: true; info: ValidatedImageInfo } | { ok: false; code: string; message: string } {
  if (!buffer || buffer.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_FILE',
      message: 'The uploaded screenshot file is empty.',
    };
  }

  if (buffer.length > maxSizeBytes) {
    const maxMb = Math.round((maxSizeBytes / (1024 * 1024)) * 10) / 10;
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: `Screenshot exceeds the ${maxMb} MB server upload limit.`,
    };
  }

  const detectedMime = detectMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    return {
      ok: false,
      code: 'UNSUPPORTED_IMAGE_FORMAT',
      message: `Unsupported image format (${declaredMime || 'unknown'}). Upload a valid PNG, JPG/JPEG, or WebP screenshot.`,
    };
  }

  let dims: { width: number; height: number } | null = null;
  if (detectedMime === 'image/png') {
    dims = extractPngDimensions(buffer);
  } else if (detectedMime === 'image/jpeg') {
    dims = extractJpegDimensions(buffer);
  } else if (detectedMime === 'image/webp') {
    dims = extractWebpDimensions(buffer);
  }

  return {
    ok: true,
    info: {
      mimeType: detectedMime,
      sizeBytes: buffer.length,
      widthPx: dims?.width ?? null,
      heightPx: dims?.height ?? null,
    },
  };
}
