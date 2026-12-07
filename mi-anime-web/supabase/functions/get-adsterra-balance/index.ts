import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = new Set([
  'https://jox-max.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://jox-max.github.io';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(req: Request, payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...getCorsHeaders(req),
      'Content-Type': 'application/json',
    },
  });
}

function formatYmd(date: Date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: getCorsHeaders(req) });
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse(
        req,
        { success: false, error: 'Configuración de Supabase incompleta.' },
        500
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
      return jsonResponse(req, { success: false, error: 'No autorizado.' }, 401);
    }

    const { data: profile } = await client
      .from('perfiles')
      .select('rol')
      .eq('id', user.id)
      .maybeSingle();

    if (String(profile?.rol || '').toLowerCase() !== 'admin') {
      return jsonResponse(
        req,
        { success: false, error: 'Acceso solo para administradores.' },
        403
      );
    }

    const body = await req.json().catch(() => ({}));
    let apiKey = String(
      Deno.env.get('ADSTERRA_API_KEY') || Deno.env.get('ADSTERRA_API_TOKEN') || ''
    ).trim();

    if (!apiKey) {
      const { data: tokenRow } = await client
        .from('admin_privado')
        .select('valor')
        .eq('clave', 'adsterra_api_token')
        .maybeSingle();
      apiKey = String(tokenRow?.valor || '').trim();
    }

    if (!apiKey) {
      apiKey = String(body?.token || body?.apiToken || body?.apiKey || '').trim();
    }

    if (!apiKey) {
      return jsonResponse(
        req,
        {
          success: false,
          error: 'Falta configurar el secreto ADSTERRA_API_KEY en Supabase.',
        },
        400
      );
    }

    const now = new Date();
    const defaultFinish = formatYmd(now);
    const startObj = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const defaultStart = formatYmd(startObj);

    const startDate = String(body?.startDate || defaultStart).trim();
    const finishDate = String(body?.finishDate || defaultFinish).trim();
    const groupBy = String(body?.groupBy || 'date').trim();

    const params = new URLSearchParams();
    if (startDate) params.set('start_date', startDate);
    if (finishDate) params.set('finish_date', finishDate);
    if (groupBy) params.set('group_by', groupBy);

    const apiRes = await fetch(
      `https://api3.adsterratools.com/publisher/stats.json?${params.toString()}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-API-Key': apiKey,
        },
      }
    );

    const contentType = String(apiRes.headers.get('content-type') || '').toLowerCase();
    const rawText = await apiRes.text();

    if (!apiRes.ok || !contentType.includes('application/json')) {
      return jsonResponse(
        req,
        {
          success: false,
          error:
            apiRes.status === 401 || apiRes.status === 403
              ? 'ADSTERRA_API_KEY rechazada por Adsterra.'
              : 'No se pudo conectar con la API de Adsterra.',
        },
        apiRes.ok ? 502 : apiRes.status
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return jsonResponse(
        req,
        {
          success: false,
          error: 'Respuesta inválida de Adsterra.',
        },
        502
      );
    }

    const rawItems = Array.isArray(parsed?.items)
      ? parsed.items
      : Array.isArray(parsed?.data)
      ? parsed.data
      : Array.isArray(parsed)
      ? parsed
      : [];

    let totalRevenue = 0;
    let totalImpressions = 0;
    let totalClicks = 0;

    const daily = rawItems.map((row: Record<string, unknown>) => {
      const impressions = Number(row?.impression ?? row?.impressions ?? 0) || 0;
      const clicks = Number(row?.clicks ?? 0) || 0;
      const revenue = Number(row?.revenue ?? 0) || 0;
      const cpm =
        Number(row?.cpm ?? 0) || (impressions > 0 ? (revenue / impressions) * 1000 : 0);
      const ctr =
        Number(row?.ctr ?? 0) || (impressions > 0 ? (clicks / impressions) * 100 : 0);

      totalRevenue += revenue;
      totalImpressions += impressions;
      totalClicks += clicks;

      return {
        date: String(row?.date || row?.dimension || finishDate),
        impressions,
        clicks,
        cpm,
        ctr,
        revenue,
      };
    });

    daily.sort((a, b) => String(b.date).localeCompare(String(a.date)));

    const todayRow = daily.find((d) => d.date === finishDate);
    const todayRevenue = Number((todayRow ? todayRow.revenue : 0).toFixed(4));
    const roundedTotalRevenue = Number(totalRevenue.toFixed(4));
    const avgCpm =
      totalImpressions > 0 ? Number(((totalRevenue / totalImpressions) * 1000).toFixed(4)) : 0;
    const avgCtr =
      totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(4)) : 0;

    return jsonResponse(req, {
      success: true,
      today_revenue: todayRevenue,
      total_revenue: roundedTotalRevenue,
      impressions: totalImpressions,
      cpm: avgCpm,
      today_impressions: todayRow ? todayRow.impressions : 0,
      today_clicks: todayRow ? todayRow.clicks : 0,
      total_clicks: totalClicks,
      avg_ctr: avgCtr,
      start_date: startDate,
      finish_date: finishDate,
      today_date: finishDate,
      daily,
    });
  } catch (err) {
    return jsonResponse(
      req,
      {
        success: false,
        error:
          err instanceof Error && err.message
            ? err.message
            : 'Error interno al consultar Adsterra.',
      },
      500
    );
  }
});
