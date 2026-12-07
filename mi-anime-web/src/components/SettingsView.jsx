import { useState } from 'react';
import {
  Check,
  ChevronRight,
  FastForward,
  Heart,
  Inbox,
  Languages,
  LayoutGrid,
  Palette,
  PlaySquare,
  RotateCcw,
  Square,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  ACCENT_THEMES,
  BG_THEMES,
  DEFAULT_PREFS,
  loadThemePrefs,
  saveAndApplyTheme,
} from '../lib/theme';

function ToggleSwitch({ checked }) {
  return (
    <span
      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
        checked ? 'bg-rose-600 justify-end' : 'bg-white/15 justify-start'
      }`}
    >
      <span className="w-4 h-4 rounded-full bg-white shadow" />
    </span>
  );
}

export default function SettingsView({
  onOpenSupportJox,
  onOpenSupport,
  onSyncThemePrefs,
  onClearWatchHistory,
}) {
  const [prefs, setPrefs] = useState(() => loadThemePrefs());
  const [historyCleared, setHistoryCleared] = useState(false);

  const updatePref = (patch) => {
    const next = saveAndApplyTheme({ ...prefs, ...patch });
    setPrefs(next);
    onSyncThemePrefs?.(next);
  };

  const resetPrefs = () => {
    const next = saveAndApplyTheme(DEFAULT_PREFS);
    setPrefs(next);
    onSyncThemePrefs?.(next);
  };

  return (
    <div className="space-y-5 pb-28 max-w-2xl mx-auto">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-rose-400" />
          <h2 className="text-base font-bold text-white tracking-tight">Ajustes</h2>
        </div>
        <button
          type="button"
          onClick={resetPrefs}
          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-medium text-zinc-400 hover:text-white flex items-center gap-1.5 transition"
        >
          <RotateCcw className="w-3 h-3" />
          Restaurar
        </button>
      </div>

      {/* Apariencia: Tema de acento y fondo en un bloque limpio */}
      <section className="bg-[#161616] border border-white/10 rounded-lg divide-y divide-white/5 overflow-hidden">
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Color de acento
            </h3>
            {onOpenSupportJox && (
              <button
                type="button"
                onClick={onOpenSupportJox}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-purple-600 to-amber-500 hover:from-purple-500 hover:to-amber-400 text-white text-[11px] font-extrabold shrink-0 shadow transition"
              >
                <Heart className="w-3 h-3 fill-white" />
                Apoya a Jox-max
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.values(ACCENT_THEMES).map((theme) => {
              const active = prefs.accent === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => updatePref({ accent: theme.id })}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition ${
                    active
                      ? 'border-white/50 bg-white/10 text-white'
                      : 'border-white/5 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: theme.primary }}
                    >
                      {active && <Check className="w-2.5 h-2.5 text-white" />}
                    </span>
                    <span className="truncate">{theme.name}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Fondo de pantalla
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {Object.values(BG_THEMES).map((bg) => {
              const active = prefs.bg === bg.id;
              return (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => updatePref({ bg: bg.id })}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition ${
                    active
                      ? 'border-white/50 bg-white/10 text-white'
                      : 'border-white/5 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                    style={{ backgroundColor: bg.bg }}
                  />
                  <span className="truncate">{bg.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Preferencias generales estilo lista */}
      <section className="bg-[#161616] border border-white/10 rounded-lg divide-y divide-white/5 overflow-hidden">
        <button
          type="button"
          onClick={() => updatePref({ compactGrid: !prefs.compactGrid })}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <LayoutGrid className="w-4 h-4 text-zinc-400 shrink-0" />
            <span className="text-xs font-medium text-zinc-200 truncate">
              Cuadrícula compacta (3 columnas)
            </span>
          </span>
          <ToggleSwitch checked={prefs.compactGrid} />
        </button>

        <button
          type="button"
          onClick={() => updatePref({ sharpCorners: !prefs.sharpCorners })}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <Square className="w-4 h-4 text-zinc-400 shrink-0" />
            <span className="text-xs font-medium text-zinc-200 truncate">
              Bordes rectos minimalistas
            </span>
          </span>
          <ToggleSwitch checked={prefs.sharpCorners} />
        </button>

        <button
          type="button"
          onClick={() => updatePref({ dataSaver: !prefs.dataSaver })}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="min-w-0">
              <span className="block text-xs font-medium text-zinc-200 truncate">
                Modo ahorro de datos
              </span>
              <span className="block text-[11px] text-zinc-500 truncate">
                Prioriza caché local y reduce precarga de imágenes
              </span>
            </span>
          </span>
          <ToggleSwitch checked={prefs.dataSaver} />
        </button>
      </section>

      {/* Reproducción estilo Netflix / Crunchyroll */}
      <section className="bg-[#161616] border border-white/10 rounded-lg divide-y divide-white/5 overflow-hidden">
        <div className="px-4 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Reproducción y Anime
          </h3>
        </div>

        <button
          type="button"
          onClick={() => updatePref({ autoNextEpisode: !prefs.autoNextEpisode })}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <PlaySquare className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="min-w-0">
              <span className="block text-xs font-medium text-zinc-200 truncate">
                Auto-reproducir siguiente capítulo
              </span>
              <span className="block text-[11px] text-zinc-500 truncate">
                Pasa automáticamente al próximo episodio al terminar
              </span>
            </span>
          </span>
          <ToggleSwitch checked={Boolean(prefs.autoNextEpisode)} />
        </button>

        <button
          type="button"
          onClick={() => updatePref({ skipIntroButton: !prefs.skipIntroButton })}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <FastForward className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="min-w-0">
              <span className="block text-xs font-medium text-zinc-200 truncate">
                Botón &quot;Saltar Intro (+85s)&quot;
              </span>
              <span className="block text-[11px] text-zinc-500 truncate">
                Atajo rápido durante el opening de cada episodio
              </span>
            </span>
          </span>
          <ToggleSwitch checked={Boolean(prefs.skipIntroButton)} />
        </button>

        <div className="p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Languages className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="text-xs font-medium text-zinc-200">
              Audio / Idioma preferido
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'sub', label: 'Sub Español' },
              { id: 'latino', label: 'Latino' },
            ].map((opt) => {
              const active = (prefs.preferredAudio || 'todos') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updatePref({ preferredAudio: opt.id })}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-medium transition ${
                    active
                      ? 'border-white/50 bg-white/10 text-white'
                      : 'border-white/5 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {onClearWatchHistory && (
          <button
            type="button"
            onClick={() => {
              onClearWatchHistory();
              setHistoryCleared(true);
              setTimeout(() => setHistoryCleared(false), 2500);
            }}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition text-left"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Trash2 className="w-4 h-4 text-zinc-400 shrink-0" />
              <span className="min-w-0">
                <span className="block text-xs font-medium text-zinc-200 truncate">
                  Limpiar &quot;Continuar viendo&quot;
                </span>
                <span className="block text-[11px] text-zinc-500 truncate">
                  {historyCleared ? 'Historial limpiado' : 'Reinicia tu historial y progreso local'}
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
          </button>
        )}
      </section>

      {/* Soporte */}
      {onOpenSupport && (
        <section className="bg-[#161616] border border-white/10 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={onOpenSupport}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition text-left"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Inbox className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="min-w-0">
                <span className="block text-xs font-medium text-zinc-200 truncate">
                  Pedir anime o reportar fallo
                </span>
                <span className="block text-[11px] text-zinc-500 truncate">
                  Envía sugerencias y reportes al administrador
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
          </button>
        </section>
      )}
    </div>
  );
}
