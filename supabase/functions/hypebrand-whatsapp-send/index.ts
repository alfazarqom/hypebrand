import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { asObject, buildMetaPayload } from '../_shared/whatsapp.ts';

const GRAPH_API_VERSION = 'v27.0';
const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'content-type': 'application/json' },
});

function getAdmin() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? '';
  if (!url || !key) throw new Error('SUPABASE_SERVER_CONFIGURATION_ERROR');
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  let body: Record<string, unknown>;
  try {
    body = asObject(await req.json());
  } catch {
    return json({ error: 'INVALID_JSON' }, 400);
  }
  const payload = buildMetaPayload(body);
  const to = typeof payload.to === 'string' ? payload.to : '';
  const type = typeof payload.type === 'string' ? payload.type : '';
  if (!to || !type || !['text', 'image', 'document', 'interactive'].includes(type)) {
    return json({ error: 'INVALID_MESSAGE_REQUEST' }, 400);
  }
  if (type === 'text' && !asObject(payload.text).body) return json({ error: 'MESSAGE_TEXT_REQUIRED' }, 400);
  if ((type === 'image' || type === 'document') && !asObject(payload[type]).id && !asObject(payload[type]).link) {
    return json({ error: 'MEDIA_ID_OR_LINK_REQUIRED' }, 400);
  }

  try {
    const db = getAdmin();
    const { data: config, error: configError } = await db.from('hypebrand_whatsapp_configuration')
      .select('phone_number_id, access_token').eq('is_active', true).maybeSingle();
    if (configError) throw configError;
    if (!config?.phone_number_id || !config?.access_token) {
      return json({ error: 'WHATSAPP_CONFIGURATION_NOT_FOUND' }, 500);
    }

    const response = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${config.phone_number_id}/messages`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.access_token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const metaResponse = asObject(await response.json().catch(() => ({})));
    const messages = Array.isArray(metaResponse.messages) ? metaResponse.messages : [];
    const wamid = typeof asObject(messages[0]).id === 'string' ? asObject(messages[0]).id as string : null;
    const errorObject = metaResponse.error ?? null;
    const messageText = type === 'text' ? String(asObject(payload.text).body ?? '') :
      type === 'interactive' ? String(asObject(asObject(payload.interactive).body).text ?? '') :
      String(asObject(payload[type]).caption ?? `[${type}]`);

    const { error: insertError } = await db.from('hypebrand_whatsapp').insert({
      wa_id: to,
      message_id: wamid,
      direction: 'outbound',
      message_type: type,
      message: messageText,
      media_id: type === 'image' || type === 'document' ?
        (typeof asObject(payload[type]).id === 'string' ? asObject(payload[type]).id : null) : null,
      status: response.ok ? 'sent' : 'failed',
      timestamp: new Date().toISOString(),
    });
    if (insertError) console.error('Could not log outbound WhatsApp message', insertError);
    return json({ success: response.ok, message_id: wamid, data: metaResponse, error: errorObject }, response.ok ? 200 : 502);
  } catch (error) {
    console.error('hypebrand-whatsapp-send failed', error);
    return json({ error: 'MESSAGE_SEND_FAILED' }, 500);
  }
});
