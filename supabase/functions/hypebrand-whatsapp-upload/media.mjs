export const MAX_WHATSAPP_IMAGE_BYTES = 5 * 1024 * 1024;

export function getWhatsAppImageValidationError(file) {
  if (!file || !['image/jpeg', 'image/png'].includes(String(file.type || '').toLowerCase())) {
    return 'UNSUPPORTED_IMAGE_TYPE';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) return 'INVALID_IMAGE_SIZE';
  if (file.size > MAX_WHATSAPP_IMAGE_BYTES) return 'IMAGE_TOO_LARGE';
  return null;
}
