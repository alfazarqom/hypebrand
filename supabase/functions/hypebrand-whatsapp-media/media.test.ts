import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMediaId, isSupportedImageMimeType, isAllowedMetaMediaUrl } from './media.ts';

test('accepts a non-empty Meta media ID and rejects unsafe input', () => {
  assert.equal(normalizeMediaId('  1234567890  '), '1234567890');
  assert.equal(normalizeMediaId(''), null);
  assert.equal(normalizeMediaId('https://example.com'), null);
});

test('allows supported image MIME types only', () => {
  assert.equal(isSupportedImageMimeType('image/jpeg'), true);
  assert.equal(isSupportedImageMimeType('image/png'), true);
  assert.equal(isSupportedImageMimeType('image/webp'), true);
  assert.equal(isSupportedImageMimeType('application/pdf'), false);
  assert.equal(isSupportedImageMimeType('text/html'), false);
});

test('accepts only HTTPS Meta media download URLs', () => {
  assert.equal(isAllowedMetaMediaUrl('https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1'), true);
  assert.equal(isAllowedMetaMediaUrl('http://lookaside.fbsbx.com/file'), false);
  assert.equal(isAllowedMetaMediaUrl('https://evil.example/file'), false);
});
