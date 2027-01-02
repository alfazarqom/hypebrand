export function normalizeMediaId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const mediaId = value.trim();
  return /^[A-Za-z0-9_-]{1,256}$/.test(mediaId) ? mediaId : null;
}

export function isSupportedImageMimeType(value: string | null): boolean {
  return typeof value === 'string' && /^image\/(jpeg|png|webp)$/i.test(value.split(';', 1)[0].trim());
}

export function isAllowedMetaMediaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'lookaside.fbsbx.com';
  } catch {
    return false;
  }
}
