import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { asObject, extractMediaId, extractMessageText, resolveSender, shouldAdvanceStatus, verifyMetaSignature } from '../_shared/whatsapp.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
});

function getAdmin() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? '';
  if (!url || !key) throw new Error('SUPABASE_SERVER_CONFIGURATION_ERROR');
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function getActiveConfig(phoneNumberId?: string | null) {
  const db = getAdmin();
  let query = db.from('hypebrand_whatsapp_configuration')
    .select('phone_number_id, access_token, verify_token, app_secret')
    .eq('is_active', true);
  if (phoneNumberId) query = query.eq('phone_number_id', phoneNumberId);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

async function handleInbound(db: ReturnType<typeof getAdmin>, message: Record<string, unknown>, contacts: unknown[]) {
  const messageId = typeof message.id === 'string' ? message.id : null;
  if (!messageId) return;
  const { data: existing, error: lookupError } = await db.from('hypebrand_whatsapp')
    .select('id').eq('message_id', messageId).maybeSingle();
  if (lookupError) throw lookupError;
  if (existing) return;

  const sender = resolveSender(message, contacts);
  const messageType = typeof message.type === 'string' ? message.type : 'unknown';
  const rawTimestamp = typeof message.timestamp === 'string' ? Number(message.timestamp) : NaN;
  const timestamp = Number.isFinite(rawTimestamp) ? new Date(rawTimestamp * 1000).toISOString() : new Date().toISOString();
  const { error } = await db.from('hypebrand_whatsapp').insert({
    wa_id: sender.waId,
    name: sender.name,
    message_id: messageId,
    direction: 'inbound',
    message_type: messageType,
    message: extractMessageText(message),
    media_id: extractMediaId(message),
    status: 'received',
    timestamp,
  });
  if (error) throw error;
}

async function handleStatus(db: ReturnType<typeof getAdmin>, statusEvent: Record<string, unknown>) {
  const messageId = typeof statusEvent.id === 'string' ? statusEvent.id : null;
  const nextStatus = typeof statusEvent.status === 'string' ? statusEvent.status : null;
  if (!messageId || !nextStatus) return;
  const { data: current, error: lookupError } = await db.from('hypebrand_whatsapp')
    .select('status').eq('message_id', messageId).maybeSingle();
  if (lookupError) throw lookupError;
  if (!current || !shouldAdvanceStatus(typeof current.status === 'string' ? current.status : null, nextStatus)) return;
  const { error } = await db.from('hypebrand_whatsapp').update({ status: nextStatus }).eq('message_id', messageId);
  if (error) throw error;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'GET') {
    try {
      const url = new URL(req.url);
      const config = await getActiveConfig();
      if (!config?.verify_token) return new Response('Webhook verify token is not configured', { status: 500 });
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token') ?? '';
      const challenge = url.searchParams.get('hub.challenge') ?? '';
      if (mode === 'subscribe' && token === config.verify_token) {
        return new Response(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
      }
      return new Response('Forbidden', { status: 403 });
    } catch {
      return new Response('Webhook configuration unavailable', { status: 500 });
    }
  }
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  try {
    const rawBody = new Uint8Array(await req.arrayBuffer());
    let payload: Record<string, unknown>;
    try {
      payload = asObject(JSON.parse(new TextDecoder().decode(rawBody)));
    } catch {
      return json({ error: 'INVALID_JSON' }, 400);
    }
    if (payload.object !== 'whatsapp_business_account') return json({ received: true, ignored: true });

    const entryList = Array.isArray(payload.entry) ? payload.entry : [];
    const phoneNumberId = entryList.map(asObject)
      .flatMap((entry) => Array.isArray(entry.changes) ? entry.changes : [])
      .map(asObject)
      .map((change) => asObject(change.value))
      .map((value) => asObject(value.metadata).phone_number_id)
      .find((value) => typeof value === 'string');
    const config = await getActiveConfig(typeof phoneNumberId === 'string' ? phoneNumberId : null);
    if (!config?.app_secret) return json({ error: 'WEBHOOK_CONFIGURATION_NOT_FOUND' }, 500);
    const valid = await verifyMetaSignature(rawBody, req.headers.get('x-hub-signature-256'), config.app_secret);
    if (!valid) return json({ error: 'INVALID_SIGNATURE' }, 401);

    const db = getAdmin();
    for (const rawEntry of entryList) {
      const entry = asObject(rawEntry);
      const changes = Array.isArray(entry.changes) ? entry.changes : [];
      for (const rawChange of changes) {
        const change = asObject(rawChange);
        if (change.field !== 'messages') continue;
        const value = asObject(change.value);
        const contacts = Array.isArray(value.contacts) ? value.contacts : [];
        const statuses = Array.isArray(value.statuses) ? value.statuses : [];
        const messages = Array.isArray(value.messages) ? value.messages : [];
        for (const rawStatus of statuses) await handleStatus(db, asObject(rawStatus));
        for (const rawMessage of messages) await handleInbound(db, asObject(rawMessage), contacts);
      }
    }
    return json({ received: true });
  } catch (error) {
    console.error('hypebrand-whatsapp-webhook failed', error);
    return json({ error: 'WEBHOOK_PROCESSING_FAILED' }, 500);
  }
});
