import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  MousePointerClick,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import {
  EMPTY_ADSTERRA_STATS,
  fetchAdsterraPublisherStats,
  loadCachedAdsterraStats,
  loadLocalAdsterraToken,
  resolveAdminAdsterraToken,
  saveAdminAdsterraToken,
} from '../lib/adsterraStats';

export default function AdsterraStatsPanel({ isAdmin = false }) {
  const [apiToken, setApiToken] = useState(() => loadLocalAdsterraToken());
  const [tokenInput, setTokenInput] = useState(() => loadLocalAdsterraToken());
  const [showTokenBox, setShowTokenBox] = useState(false);
  const [revealToken, setRevealToken] = useState(false);

  const [stats, setStats] = useState(() => loadCachedAdsterraStats() || EMPTY_ADSTERRA_STATS);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sourceTag, setSourceTag] = useState('');
  const [tokenSavedMsg, setTokenSavedMsg] = useState(false);

  const syncBalance = useCallback(
    async ({ silent = false, overrideToken = null } = {}) => {
      if (isAdmin !== true) return;
      if (!silent) setLoading(true);
      setErrorMsg('');

      try {
        const tokenToUse =
          overrideToken !== null
            ? overrideToken
            : apiToken || (await resolveAdminAdsterraToken(true));

        if (tokenToUse && tokenToUse !== apiToken) {
          setApiToken(tokenToUse);
          setTokenInput(tokenToUse);
        }

        const res = await fetchAdsterraPublisherStats({
          apiToken: tokenToUse,
          isAdmin: true,
        });
        setStats(res.stats || EMPTY_ADSTERRA_STATS);
        setSourceTag(res.source === 'edge' ? 'Proxy Supabase' : 'API Adsterra');
      } catch (err) {
        setStats(EMPTY_ADSTERRA_STATS);
        setErrorMsg(
          err?.message || 'No se pudo conectar con Adsterra. Verifica tu Token de API.'
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isAdmin, apiToken]
  );

  // Actualización automática al entrar al Panel Admin
  useEffect(() => {
    if (isAdmin !== true) return;
    syncBalance();
  }, [isAdmin, syncBalance]);

  if (isAdmin !== true) return null;

  const handleSaveToken = async (e) => {
    e.preventDefault();
    const saved = await saveAdminAdsterraToken(tokenInput, true);
    setApiToken(saved);
    setTokenSavedMsg(true);
    setTimeout(() => setTokenSavedMsg(false), 2200);
    if (saved) {
      setShowTokenBox(false);
      syncBalance({ overrideToken: saved });
    }
  };

  const maxDailyRev = Math.max(
    0.01,
    ...((stats?.daily || []).slice(0, 14).map((d) => Number(d.revenue) || 0))
  );

  const updatedLabel = stats?.fetchedAt
    ? new Date(stats.fetchedAt).toLocaleTimeString('es-PE', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <div className="mt-3 pt-4 border-t border-white/10 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
            <DollarSign className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-bold text-white truncate">
              Ganancias Reales Adsterra ($ USD)
            </h4>
            <p className="text-[10px] text-zinc-400 truncate">
              {stats?.fetchedAt && !errorMsg ? (
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  {sourceTag || 'Conectado'} {updatedLabel ? `· Act. ${updatedLabel}` : ''}
                </span>
              ) : (
                'Ganancias de hoy y acumulado del mes en USD vía Supabase'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowTokenBox((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-medium text-zinc-200 flex items-center gap-1.5 transition"
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-400" />
            {showTokenBox ? 'Ocultar Token' : 'API Token'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => syncBalance()}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-[11px] font-bold text-white flex items-center gap-1.5 shadow transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Consultando...' : 'Actualizar saldo'}
          </button>
        </div>
      </div>

      {showTokenBox && (
        <form
          onSubmit={handleSaveToken}
          className="rounded-2xl bg-[#0A0A0A] border border-white/10 p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[11px] font-semibold text-zinc-200">
              API Token de Adsterra (opcional si usas Supabase Secret ADSTERRA_API_KEY)
            </label>
            {tokenSavedMsg && (
              <span className="text-[10px] font-semibold text-emerald-400">
                Token guardado de forma segura
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type={revealToken ? 'text' : 'password'}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Pega tu X-API-Key de Adsterra..."
                className="w-full bg-[#161616] border border-white/10 rounded-xl pl-3 pr-9 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-500/60"
              />
              <button
                type="button"
                onClick={() => setRevealToken((p) => !p)}
                aria-label="Mostrar u ocultar API Token"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                {revealToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition shrink-0"
            >
              Guardar
            </button>
          </div>
        </form>
      )}

      {errorMsg && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3 text-[11px] text-amber-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <a
            href="https://beta.publishers.adsterra.com/stats"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-extrabold shrink-0 transition"
          >
            Abrir Dashboard Adsterra
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}

      {/* Tarjetas métricas reales en USD */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-[#0A0A0A] border border-emerald-500/30 rounded-2xl p-3">
          <p className="text-[10px] text-zinc-400 flex items-center gap-1">
            <DollarSign className="w-3 h-3 text-emerald-400" />
            Saldo hoy ($ USD)
          </p>
          <p className="text-xl font-black text-emerald-400 mt-1">
            ${(stats?.todayRevenue ?? 0).toFixed(2)}
          </p>
          <p className="text-[10px] text-zinc-500 mt-0.5">
            {(stats?.todayImpressions ?? 0).toLocaleString('en-US')} imp · {stats?.todayClicks ?? 0} clics
          </p>
        </div>

        <div className="bg-[#0A0A0A] border border-emerald-500/20 rounded-2xl p-3">
          <p className="text-[10px] text-zinc-400 flex items-center gap-1">
            <TrendingUp className="w-3 h-3 text-emerald-300" />
            Acumulado del mes ($ USD)
          </p>
          <p className="text-xl font-black text-white mt-1">
            ${(stats?.total30dRevenue ?? 0).toFixed(2)}
          </p>
          <p className="text-[10px] text-zinc-500 mt-0.5">
            {stats?.startDate && stats?.finishDate
              ? `${stats.startDate.slice(5)} al ${stats.finishDate.slice(5)}`
              : 'Mes actual'}
          </p>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-3">
          <p className="text-[10px] text-zinc-400 flex items-center gap-1">
            <Eye className="w-3 h-3 text-sky-400" />
            Impresiones totales
          </p>
          <p className="text-xl font-black text-white mt-1">
            {(stats?.total30dImpressions ?? 0).toLocaleString('en-US')}
          </p>
          <p className="text-[10px] text-zinc-500 mt-0.5">Mes actual</p>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-3">
          <p className="text-[10px] text-zinc-400 flex items-center gap-1">
            <MousePointerClick className="w-3 h-3 text-amber-400" />
            CPM promedio
          </p>
          <p className="text-xl font-black text-white mt-1">
            ${(stats?.avgCpm ?? 0).toFixed(2)}
          </p>
          <p className="text-[10px] text-zinc-500 mt-0.5">
            {(stats?.total30dClicks ?? 0).toLocaleString('en-US')} clics · CTR {(stats?.avgCtr ?? 0).toFixed(2)}%
          </p>
        </div>
      </div>

      {stats?.daily?.length > 0 && (
        <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-400 uppercase tracking-wider">
            <span>Historial reciente Adsterra</span>
            <span>Imp · Clics · USD</span>
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {stats.daily.slice(0, 14).map((day) => {
              const barPct = Math.min(100, Math.max(4, (day.revenue / maxDailyRev) * 100));
              return (
                <div key={day.date} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-zinc-300">{day.date}</span>
                    <span className="text-zinc-400">
                      {day.impressions.toLocaleString('en-US')} · {day.clicks} ·{' '}
                      <strong className="text-emerald-400">${day.revenue.toFixed(3)}</strong>
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-white/5 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
