import { supabase } from './supabase';

const EP_COUNTER_KEY = 'kronoanime_ad_ep_counter_v1';
const AD_METRICS_KEY = 'kronoanime_ad_metrics_v1';
const AD_DAILY_KEY = 'kronoanime_ad_daily_v1';
const VIP_PAYMENTS_KEY = 'kronoanime_vip_payments_v1';

export function recordEpisodePlayAndShouldShowInterstitial(isUserVip) {
  if (isUserVip === true) return false;
  try {
    const prev = Number.parseInt(localStorage.getItem(EP_COUNTER_KEY) || '0', 10) || 0;
    const next = prev + 1;
    localStorage.setItem(EP_COUNTER_KEY, String(next));
    return next % 3 === 0;
  } catch {
    return false;
  }
}

export function getLocalAdStats() {
  try {
    const raw = localStorage.getItem(AD_METRICS_KEY);
    if (!raw) return { banner: 0, preroll: 0, midroll: 0, postroll: 0, interstitial: 0, total: 0 };
    const parsed = JSON.parse(raw);
    const banner = Number(parsed.banner) || 0;
    const preroll = Number(parsed.preroll) || 0;
    const midroll = Number(parsed.midroll) || 0;
    const postroll = Number(parsed.postroll) || 0;
    const interstitial = Number(parsed.interstitial) || 0;
    return {
      banner,
      preroll,
      midroll,
      postroll,
      interstitial,
      total: banner + preroll + midroll + postroll + interstitial,
    };
  } catch {
    return { banner: 0, preroll: 0, midroll: 0, postroll: 0, interstitial: 0, total: 0 };
  }
}

export async function recordAdImpression(kind = 'banner', isUserVip = false) {
  if (isUserVip === true) return;
  let nextTotal = 1;
  try {
    const cur = getLocalAdStats();
    const updated = {
      banner: cur.banner + (kind === 'banner' ? 1 : 0),
      preroll: cur.preroll + (kind === 'preroll' ? 1 : 0),
      midroll: cur.midroll + (kind === 'midroll' ? 1 : 0),
      postroll: cur.postroll + (kind === 'postroll' ? 1 : 0),
      interstitial: cur.interstitial + (kind === 'interstitial' ? 1 : 0),
    };
    nextTotal =
      updated.banner +
      updated.preroll +
      updated.midroll +
      updated.postroll +
      updated.interstitial;
    localStorage.setItem(AD_METRICS_KEY, JSON.stringify(updated));

    const todayKey = new Date().toISOString().slice(0, 10);
    const rawDaily = localStorage.getItem(AD_DAILY_KEY);
    const dailyMap = rawDaily ? JSON.parse(rawDaily) : {};
    dailyMap[todayKey] = (Number(dailyMap[todayKey]) || 0) + 1;
    const trimmedKeys = Object.keys(dailyMap).sort().slice(-14);
    const trimmedDaily = {};
    for (const k of trimmedKeys) trimmedDaily[k] = dailyMap[k];
    localStorage.setItem(AD_DAILY_KEY, JSON.stringify(trimmedDaily));
  } catch {}

  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    const { data } = await supabase
      .from('metricas_anuncios')
      .select('impresiones')
      .eq('id', 1)
      .maybeSingle();
    if (data) {
      const serverCount = Number(data.impresiones) || 0;
      await supabase
        .from('metricas_anuncios')
        .update({
          impresiones: Math.max(serverCount + 1, nextTotal),
          updated_at: new Date().toISOString(),
        })
        .eq('id', 1);
    } else {
      await supabase
        .from('metricas_anuncios')
        .upsert({ id: 1, impresiones: nextTotal, updated_at: new Date().toISOString() });
    }
  } catch {
    // Tabla opcional; métricas locales siguen funcionando
  }
}

export function getLocalDailyAdStats(days = 7) {
  let dailyMap = {};
  try {
    const raw = localStorage.getItem(AD_DAILY_KEY);
    if (raw) dailyMap = JSON.parse(raw) || {};
  } catch {}

  const result = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' });
    result.push({
      date: key,
      label,
      impressions: Number(dailyMap[key]) || 0,
    });
  }
  return result;
}

export async function fetchAdImpressionsCount() {
  const local = getLocalAdStats();
  try {
    const { data, error } = await supabase
      .from('metricas_anuncios')
      .select('impresiones')
      .eq('id', 1)
      .maybeSingle();
    if (!error && data && Number.isFinite(Number(data.impresiones))) {
      return Math.max(Number(data.impresiones), local.total);
    }
  } catch {}
  return local.total;
}

export function loadLocalVipPayments() {
  try {
    const raw = localStorage.getItem(VIP_PAYMENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function recordVipPayment({
  usuario_id = null,
  usuario_email = 'usuario@kronoanime',
  plan = '30 días',
  monto = 3.0,
  metodo = 'Yape',
}) {
  const entry = {
    id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    usuario_id,
    usuario_email,
    plan,
    monto: Number(monto) || 0,
    metodo: metodo || 'Yape',
    created_at: new Date().toISOString(),
  };

  try {
    const prev = loadLocalVipPayments();
    localStorage.setItem(VIP_PAYMENTS_KEY, JSON.stringify([entry, ...prev].slice(0, 150)));
  } catch {}

  try {
    const { data, error } = await supabase
      .from('pagos_vip')
      .insert({
        usuario_id,
        usuario_email,
        plan,
        monto: Number(monto) || 0,
        metodo: metodo || 'Yape',
      })
      .select()
      .single();
    if (!error && data) return data;
  } catch {}

  return entry;
}

export async function fetchVipPayments() {
  const local = loadLocalVipPayments();
  try {
    const { data, error } = await supabase
      .from('pagos_vip')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    if (!error && Array.isArray(data) && data.length > 0) {
      return data;
    }
  } catch {}
  return local;
}

const SOCIAL_BAR_SCRIPT_ID = 'kronoanime-social-bar-script';
const AD_HOSTS = [
  'bauval.org',
  '690c468673540d9f6abcfa7db85c34de',
  '8791fa54fd4bc3eb210bb3d42b5f3ba6',
];

export function cleanupAdNodes() {
  if (typeof document === 'undefined') return;
  try {
    const byId = document.getElementById(SOCIAL_BAR_SCRIPT_ID);
    if (byId?.parentNode) byId.parentNode.removeChild(byId);

    document.querySelectorAll('script').forEach((el) => {
      const src = String(el.getAttribute('src') || '');
      const text = String(el.textContent || '');
      if (AD_HOSTS.some((h) => src.includes(h) || text.includes(h)) && el.parentNode) {
        el.parentNode.removeChild(el);
      }
    });

    // Limpiar nodos flotantes creados fuera del modal del reproductor
    const rootEl = document.getElementById('root');
    Array.from(document.body.children).forEach((child) => {
      if (child === rootEl) return;
      const tag = String(child.tagName || '').toLowerCase();
      if (tag === 'script' || tag === 'iframe' || tag === 'ins' || tag === 'div') {
        const html = String(child.outerHTML || '');
        const stylePos = child.style?.position;
        if (
          AD_HOSTS.some((h) => html.includes(h)) ||
          (stylePos === 'fixed' && !child.closest?.('#root'))
        ) {
          child.parentNode?.removeChild(child);
        }
      }
    });
  } catch {}
}

export function ensureSocialBarScript() {
  // No inyectar scripts globales fuera del contenedor Pre-roll del reproductor
  cleanupAdNodes();
}

export function removeSocialBarScript() {
  cleanupAdNodes();
}
