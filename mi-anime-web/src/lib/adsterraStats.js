import { supabase } from './supabase';

const ADSTERRA_TOKEN_KEY = 'kronoanime_adsterra_api_token_v1';
const ADSTERRA_CACHE_KEY = 'kronoanime_adsterra_stats_30d_v1';
const FRIENDLY_ADSTERRA_ERROR =
  'No se pudo conectar con Adsterra. Verifica tu Token de API en Supabase.';

export const EMPTY_ADSTERRA_STATS = {
  startDate: '',
  finishDate: '',
  todayDate: '',
  todayRevenue: 0,
  todayImpressions: 0,
  todayClicks: 0,
  total30dRevenue: 0,
  total30dImpressions: 0,
  total30dClicks: 0,
  avgCpm: 0,
  avgCtr: 0,
  daily: [],
  fetchedAt: null,
};

export function loadLocalAdsterraToken() {
  try {
    return localStorage.getItem(ADSTERRA_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export async function resolveAdminAdsterraToken(isAdmin = false) {
  if (isAdmin !== true) return '';

  const local = loadLocalAdsterraToken();
  if (local) return local;

  try {
    const { data, error } = await supabase
      .from('admin_privado')
      .select('valor')
      .eq('clave', 'adsterra_api_token')
      .maybeSingle();
    if (!error && data?.valor) {
      const clean = String(data.valor).trim();
      try {
        localStorage.setItem(ADSTERRA_TOKEN_KEY, clean);
      } catch {}
      return clean;
    }
  } catch {}

  return '';
}

export async function saveAdminAdsterraToken(token, isAdmin = false) {
  if (isAdmin !== true) return '';
  const clean = String(token || '').trim();
  try {
    if (clean) {
      localStorage.setItem(ADSTERRA_TOKEN_KEY, clean);
    } else {
      localStorage.removeItem(ADSTERRA_TOKEN_KEY);
    }
  } catch {}

  if (clean) {
    try {
      await supabase.from('admin_privado').upsert({
        clave: 'adsterra_api_token',
        valor: clean,
        updated_at: new Date().toISOString(),
      });
    } catch {}
  }

  return clean;
}

export function loadCachedAdsterraStats() {
  try {
    const raw = localStorage.getItem(ADSTERRA_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCachedAdsterraStats(payload) {
  try {
    localStorage.setItem(ADSTERRA_CACHE_KEY, JSON.stringify(payload));
  } catch {}
}

function formatYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLast30DaysWindow() {
  const now = new Date();
  const finishDate = formatYmd(now);
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    startDate: formatYmd(start),
    finishDate,
    todayDate: finishDate,
  };
}

export function normalizeAdsterra30dStats(rawJson, startDate, finishDate, todayDate) {
  const payload =
    rawJson?.data && !Array.isArray(rawJson.data) && typeof rawJson.data === 'object'
      ? rawJson.data
      : rawJson || {};

  if (
    payload.today_revenue !== undefined ||
    payload.total_revenue !== undefined ||
    (Array.isArray(payload.daily) && payload.total30dRevenue !== undefined)
  ) {
    return {
      startDate: payload.start_date || payload.startDate || startDate,
      finishDate: payload.finish_date || payload.finishDate || finishDate,
      todayDate: payload.today_date || payload.todayDate || todayDate,
      todayRevenue: Number(payload.today_revenue ?? payload.todayRevenue ?? 0) || 0,
      todayImpressions: Number(payload.today_impressions ?? payload.todayImpressions ?? 0) || 0,
      todayClicks: Number(payload.today_clicks ?? payload.todayClicks ?? 0) || 0,
      total30dRevenue:
        Number(payload.total_revenue ?? payload.total30dRevenue ?? payload.balance ?? 0) || 0,
      total30dImpressions:
        Number(payload.impressions ?? payload.total30dImpressions ?? 0) || 0,
      total30dClicks: Number(payload.total_clicks ?? payload.total30dClicks ?? 0) || 0,
      avgCpm: Number(payload.cpm ?? payload.avgCpm ?? 0) || 0,
      avgCtr: Number(payload.avg_ctr ?? payload.avgCtr ?? 0) || 0,
      daily: Array.isArray(payload.daily) ? payload.daily : [],
      fetchedAt: new Date().toISOString(),
    };
  }

  const rawItems = Array.isArray(payload?.items)
    ? payload.items
    : Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload)
    ? payload
    : [];

  if (rawItems.length === 0 && payload?.balance !== undefined) {
    const bal = Number(payload.balance) || 0;
    return {
      ...EMPTY_ADSTERRA_STATS,
      startDate,
      finishDate,
      todayDate,
      todayRevenue: Number(payload.todayRevenue ?? 0) || 0,
      total30dRevenue: bal,
      fetchedAt: new Date().toISOString(),
    };
  }

  let total30dRevenue = 0;
  let total30dImpressions = 0;
  let total30dClicks = 0;

  const daily = rawItems.map((row) => {
    const impressions = Number(row?.impression ?? row?.impressions ?? 0) || 0;
    const clicks = Number(row?.clicks ?? 0) || 0;
    const revenue = Number(row?.revenue ?? 0) || 0;
    const cpm =
      Number(row?.cpm ?? 0) || (impressions > 0 ? (revenue / impressions) * 1000 : 0);
    const ctr =
      Number(row?.ctr ?? 0) || (impressions > 0 ? (clicks / impressions) * 100 : 0);

    total30dRevenue += revenue;
    total30dImpressions += impressions;
    total30dClicks += clicks;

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

  const todayRow = daily.find((d) => d.date === todayDate);
  const avgCpm =
    total30dImpressions > 0 ? (total30dRevenue / total30dImpressions) * 1000 : 0;
  const avgCtr =
    total30dImpressions > 0 ? (total30dClicks / total30dImpressions) * 100 : 0;

  return {
    startDate,
    finishDate,
    todayDate,
    todayRevenue: todayRow ? todayRow.revenue : 0,
    todayImpressions: todayRow ? todayRow.impressions : 0,
    todayClicks: todayRow ? todayRow.clicks : 0,
    total30dRevenue,
    total30dImpressions,
    total30dClicks,
    avgCpm,
    avgCtr,
    daily,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Lee de forma segura una respuesta HTTP solo si es JSON válido,
 * evitando llamar a response.json() sobre respuestas HTML o de error.
 */
async function safeExtractJsonError(response) {
  if (!response) return '';
  const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json') || response.bodyUsed) {
    return '';
  }
  try {
    const parsed = await response.json();
    return String(parsed?.error || parsed?.message || '').trim();
  } catch {
    return '';
  }
}

export async function fetchAdsterraPublisherStats({ apiToken = '', isAdmin = false } = {}) {
  if (isAdmin !== true) {
    throw new Error('Acceso restringido a administradores.');
  }

  const { startDate, finishDate, todayDate } = getLast30DaysWindow();
  const cleanToken = String(apiToken || (await resolveAdminAdsterraToken(true)) || '').trim();

  const bodyPayload = {
    startDate,
    finishDate,
    groupBy: 'date',
  };
  // Solo enviar override si el admin configuró un token local/admin_privado;
  // si no, la Edge Function usa el secreto ADSTERRA_API_TOKEN del servidor.
  if (cleanToken) {
    bodyPayload.token = cleanToken;
  }

  let invokeResult;
  try {
    invokeResult = await supabase.functions.invoke('clever-worker', {
      body: bodyPayload,
    });
  } catch {
    throw new Error(FRIENDLY_ADSTERRA_ERROR);
  }

  const { data, error, response } = invokeResult || {};

  // Verificar estrictamente response.ok y Content-Type application/json antes de confiar en JSON
  if (response) {
    const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
    const isJson = contentType.includes('application/json');

    if (!response.ok || !isJson) {
      const serverErr = await safeExtractJsonError(response);
      if (serverErr) throw new Error(serverErr);
      if (response.status === 404) {
        throw new Error(
          'No se pudo conectar con Adsterra (función clever-worker no desplegada en Supabase). Verifica tu Token de API.'
        );
      }
      throw new Error(FRIENDLY_ADSTERRA_ERROR);
    }
  }

  if (error) {
    const errText = String(error?.message || '');
    if (errText && !/unexpected token|json|<!doctype|<html/i.test(errText)) {
      throw new Error(FRIENDLY_ADSTERRA_ERROR);
    }
    throw new Error(FRIENDLY_ADSTERRA_ERROR);
  }

  if (!data || typeof data !== 'object') {
    throw new Error(FRIENDLY_ADSTERRA_ERROR);
  }

  if (data.success === false || data.error) {
    throw new Error(String(data.error || FRIENDLY_ADSTERRA_ERROR));
  }

  const normalized = normalizeAdsterra30dStats(data, startDate, finishDate, todayDate);
  saveCachedAdsterraStats(normalized);
  return { stats: normalized, source: 'edge' };
}
