import test from 'node:test';
import assert from 'node:assert/strict';
import { extractMessageText, extractMediaId, shouldAdvanceStatus, resolveSender, buildMetaPayload } from './whatsapp.ts';

test('extracts text, interactive reply title, and media caption', () => {
  assert.equal(extractMessageText({ type: 'text', text: { body: 'Hello' } }), 'Hello');
  assert.equal(extractMessageText({ type: 'interactive', interactive: { button_reply: { title: 'Yes' } } }), 'Yes');
  assert.equal(extractMessageText({ type: 'image', image: { caption: 'Photo' } }), 'Photo');
});

test('extracts media IDs from supported media types', () => {
  assert.equal(extractMediaId({ type: 'image', image: { id: 'media-1' } }), 'media-1');
  assert.equal(extractMediaId({ type: 'document', document: { id: 'media-2' } }), 'media-2');
  assert.equal(extractMediaId({ type: 'text', text: { body: 'Hi' } }), null);
});

test('resolves phone and BSUID sender identities with contact name', () => {
  assert.deepEqual(resolveSender({ from: '628123456789' }, [{ wa_id: '628123456789', profile: { name: 'Ayu' } }]), { waId: '628123456789', name: 'Ayu' });
  assert.deepEqual(resolveSender({ from_user_id: 'bsuid-1' }, [{ user_id: 'bsuid-1', profile: { name: 'Budi' } }]), { waId: 'bsuid-1', name: 'Budi' });
});

test('prevents status regression and failed-to-sent regression', () => {
  assert.equal(shouldAdvanceStatus('read', 'delivered'), false);
  assert.equal(shouldAdvanceStatus('sent', 'delivered'), true);
  assert.equal(shouldAdvanceStatus('failed', 'sent'), false);
  assert.equal(shouldAdvanceStatus('sent', 'failed'), true);
});

test('builds Meta text and media payloads using normalized recipient IDs', () => {
  const textPayload = buildMetaPayload({ to: '+62 812-3456-789', type: 'text', text: { body: 'Hello' } });
  assert.equal(textPayload.to, '628123456789');
  assert.deepEqual(textPayload.text, { preview_url: false, body: 'Hello' });
  const imagePayload = buildMetaPayload({ to: '628123456789', type: 'image', image: { link: 'https://example.com/image.jpg', caption: 'Photo' } });
  assert.deepEqual(imagePayload.image, { link: 'https://example.com/image.jpg', caption: 'Photo' });
  assert.equal(buildMetaPayload({ to: 'bsuid-abc123', type: 'text', text: { body: 'Hello' } }).to, 'bsuid-abc123');
});
