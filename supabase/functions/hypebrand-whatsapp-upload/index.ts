import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { getWhatsAppImageValidationError } from './media.mjs';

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

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: 'INVALID_FORM_DATA' }, 400);
  }

  const file = form.get('file');
  if (!(file instanceof File)) return json({ error: 'IMAGE_FILE_REQUIRED' }, 400);
  const validationError = getWhatsAppImageValidationError(file);
  if (validationError === 'UNSUPPORTED_IMAGE_TYPE') return json({ error: validationError }, 415);
  if (validationError) return json({ error: validationError }, 400);

  try {
    const db = getAdmin();
    const { data: config, error: configError } = await db
      .from('hypebrand_whatsapp_configuration')
      .select('phone_number_id, access_token')
      .eq('is_active', true)
      .maybeSingle();

    if (configError) throw configError;
    if (!config?.phone_number_id || !config?.access_token) {
      return json({ error: 'WHATSAPP_CONFIGURATION_NOT_FOUND' }, 500);
    }

    const uploadForm = new FormData();
    uploadForm.append('messaging_product', 'whatsapp');
    uploadForm.append('file', file, file.name || 'image');

    const response = await fetch(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(config.phone_number_id)}/media`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${config.access_token}` },
        body: uploadForm,
      },
    );
    const metaResponse = await response.json().catch(() => ({}));
    const mediaId = typeof metaResponse?.id === 'string' ? metaResponse.id : null;
    if (!response.ok || !mediaId) {
      console.error('Meta WhatsApp media upload failed', response.status, metaResponse?.error?.code ?? null);
      return json({ error: 'META_MEDIA_UPLOAD_FAILED' }, 502);
    }

    return json({ success: true, media_id: mediaId });
  } catch (error) {
    console.error('hypebrand-whatsapp-upload failed', error);
    return json({ error: 'MEDIA_UPLOAD_FAILED' }, 500);
  }
});
