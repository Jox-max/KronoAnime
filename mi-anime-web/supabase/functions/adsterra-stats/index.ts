import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response(
        JSON.stringify({ error: 'Configuración de Supabase incompleta.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const client = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authErr,
    } = await client.auth.getUser();
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: 'No autorizado.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: profile } = await client
      .from('perfiles')
      .select('rol')
      .eq('id', user.id)
      .maybeSingle();

    if (String(profile?.rol || '').toLowerCase() !== 'admin') {
      return new Response(JSON.stringify({ error: 'Acceso solo para administradores.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json().catch(() => ({}));
    const token = String(
      Deno.env.get('ADSTERRA_API_TOKEN') || body?.apiKey || ''
    ).trim();

    if (!token) {
      return new Response(
        JSON.stringify({ error: 'Falta ADSTERRA_API_TOKEN o apiKey.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const startDate = String(body?.startDate || '').trim();
    const finishDate = String(body?.finishDate || '').trim();
    const groupBy = String(body?.groupBy || 'date').trim();

    const params = new URLSearchParams();
    if (startDate) params.set('start_date', startDate);
    if (finishDate) params.set('finish_date', finishDate);
    if (groupBy) params.set('group_by', groupBy);

    const apiRes = await fetch(
      `https://api3.adsterratools.com/publisher/stats.json?${params.toString()}`,
      {
        headers: {
          Accept: 'application/json',
          'X-API-Key': token,
        },
      }
    );

    const text = await apiRes.text();
    if (!apiRes.ok) {
      return new Response(
        JSON.stringify({ error: `Adsterra HTTP ${apiRes.status}: ${text.slice(0, 180)}` }),
        { status: apiRes.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(text, {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Error interno consultando Adsterra.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
