import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { isAllowedMetaMediaUrl, isSupportedImageMimeType, normalizeMediaId } from './media.ts';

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
    const value = await req.json();
    body = value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {};
  } catch {
    return json({ error: 'INVALID_JSON' }, 400);
  }

  const mediaId = normalizeMediaId(body.media_id);
  if (!mediaId) return json({ error: 'INVALID_MEDIA_ID' }, 400);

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

    const metadataUrl = new URL(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(mediaId)}`,
    );
    metadataUrl.searchParams.set('phone_number_id', config.phone_number_id);
    const metadataResponse = await fetch(metadataUrl, {
      headers: { authorization: `Bearer ${config.access_token}` },
    });
    const metadata = await metadataResponse.json().catch(() => ({}));
    if (!metadataResponse.ok || typeof metadata?.url !== 'string') {
      console.error('Meta media metadata request failed', metadataResponse.status);
      return json({ error: 'META_MEDIA_LOOKUP_FAILED' }, 502);
    }
    if (!isAllowedMetaMediaUrl(metadata.url)) {
      return json({ error: 'UNSUPPORTED_MEDIA_URL' }, 502);
    }

    const mediaResponse = await fetch(metadata.url, {
      headers: { authorization: `Bearer ${config.access_token}` },
    });
    if (!mediaResponse.ok) {
      console.error('Meta media download failed', mediaResponse.status);
      return json({ error: 'META_MEDIA_DOWNLOAD_FAILED' }, 502);
    }

    const contentType = mediaResponse.headers.get('content-type');
    if (!isSupportedImageMimeType(contentType)) {
      return json({ error: 'UNSUPPORTED_IMAGE_TYPE' }, 415);
    }

    return new Response(mediaResponse.body, {
      status: 200,
      headers: {
        ...corsHeaders,
        'content-type': contentType!.split(';', 1)[0].trim(),
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('hypebrand-whatsapp-media failed', error);
    return json({ error: 'MEDIA_RETRIEVAL_FAILED' }, 500);
  }
});
