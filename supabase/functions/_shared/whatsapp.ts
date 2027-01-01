export type JsonObject = Record<string, unknown>;

export function asObject(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonObject
    : {};
}

export function extractMessageText(message: JsonObject): string | null {
  const type = typeof message.type === 'string' ? message.type : '';
  const data = asObject(message[type]);
  if (type === 'text') return typeof data.body === 'string' ? data.body : null;
  if (type === 'interactive') {
    const reply = asObject(data.button_reply);
    const list = asObject(data.list_reply);
    const selected = Object.keys(reply).length ? reply : list;
    return typeof selected.title === 'string' ? selected.title :
      typeof selected.id === 'string' ? selected.id : null;
  }
  if (type === 'button') return typeof data.text === 'string' ? data.text :
    typeof data.payload === 'string' ? data.payload : null;
  return typeof data.caption === 'string' ? data.caption : null;
}

export function extractMediaId(message: JsonObject): string | null {
  const type = typeof message.type === 'string' ? message.type : '';
  if (!['image', 'video', 'audio', 'document', 'sticker'].includes(type)) return null;
  const id = asObject(message[type]).id;
  return typeof id === 'string' ? id : null;
}

export function resolveSender(message: JsonObject, contacts: unknown[]): { waId: string | null; name: string | null } {
  const from = typeof message.from === 'string' ? message.from :
    typeof message.from_user_id === 'string' ? message.from_user_id : null;
  const contact = contacts.map(asObject).find((item) =>
    (from && (item.wa_id === from || item.user_id === from)) ||
    (!from && typeof item.wa_id === 'string')
  );
  const profile = asObject(contact?.profile);
  return {
    waId: from ?? (typeof contact?.wa_id === 'string' ? contact.wa_id :
      typeof contact?.user_id === 'string' ? contact.user_id : null),
    name: typeof profile.name === 'string' ? profile.name : null,
  };
}

const statusRank: Record<string, number> = { sent: 1, delivered: 2, read: 3, played: 4 };
export function shouldAdvanceStatus(current: string | null, next: string): boolean {
  if (next === 'failed') return current !== 'failed';
  if (current === 'failed') return false;
  const nextRank = statusRank[next];
  if (!nextRank) return false;
  return (statusRank[current ?? ''] ?? 0) < nextRank;
}

export async function verifyMetaSignature(rawBody: Uint8Array, signatureHeader: string | null, appSecret: string): Promise<boolean> {
  if (!signatureHeader || !appSecret) return false;
  const match = /^sha256=([0-9a-f]{64})$/i.exec(signatureHeader.trim());
  if (!match) return false;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, rawBody));
  const expected = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const provided = match[1].toLowerCase();
  if (provided.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return difference === 0;
}

export function buildMetaPayload(body: JsonObject): JsonObject {
  const recipient = typeof body.to === 'string' ? body.to.trim() : '';
  const to = /^[+0-9\s().-]+$/.test(recipient) ? recipient.replace(/\D/g, '') : recipient;
  const type = typeof body.type === 'string' ? body.type : '';
  const payload: JsonObject = { messaging_product: 'whatsapp', recipient_type: 'individual', to, type };
  if (type === 'text') {
    const text = asObject(body.text);
    payload.text = { preview_url: text.preview_url === true, body: typeof text.body === 'string' ? text.body : '' };
  } else if (type === 'image' || type === 'document') {
    const media = asObject(body[type]);
    payload[type] = {
      ...(typeof media.id === 'string' && media.id ? { id: media.id } : {}),
      ...(typeof media.link === 'string' && media.link ? { link: media.link } : {}),
      ...(typeof media.caption === 'string' && media.caption ? { caption: media.caption } : {}),
      ...(typeof media.filename === 'string' && type === 'document' ? { filename: media.filename } : {}),
    };
  } else if (type === 'interactive') {
    payload.interactive = asObject(body.interactive);
  }
  return payload;
}
