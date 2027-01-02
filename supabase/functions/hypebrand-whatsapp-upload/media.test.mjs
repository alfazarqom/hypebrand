import test from 'node:test';
import assert from 'node:assert/strict';
import { getWhatsAppImageValidationError, MAX_WHATSAPP_IMAGE_BYTES } from './media.mjs';

test('accepts JPEG and PNG images within the Meta size limit', () => {
  assert.equal(getWhatsAppImageValidationError({ type: 'image/jpeg', size: 1024 }), null);
  assert.equal(getWhatsAppImageValidationError({ type: 'image/png', size: MAX_WHATSAPP_IMAGE_BYTES }), null);
});

test('rejects unsupported image formats', () => {
  assert.equal(getWhatsAppImageValidationError({ type: 'image/webp', size: 1024 }), 'UNSUPPORTED_IMAGE_TYPE');
  assert.equal(getWhatsAppImageValidationError({ type: 'image/svg+xml', size: 1024 }), 'UNSUPPORTED_IMAGE_TYPE');
});

test('rejects empty or oversized image files', () => {
  assert.equal(getWhatsAppImageValidationError({ type: 'image/jpeg', size: 0 }), 'INVALID_IMAGE_SIZE');
  assert.equal(getWhatsAppImageValidationError({ type: 'image/jpeg', size: MAX_WHATSAPP_IMAGE_BYTES + 1 }), 'IMAGE_TOO_LARGE');
});
