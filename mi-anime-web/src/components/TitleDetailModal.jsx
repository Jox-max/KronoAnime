import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Bookmark, Check, CheckCircle2, Flag, Play, Search, Share2, Star, X } from 'lucide-react';
import { formatChapterDisplayTitle, getSeasonOrderValue, parseVideoSource } from '../lib/videoUtils';
import { supabase } from '../lib/supabase';

const CHAPTER_BATCH_SIZE = 40;

function formatMinuteLabel(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

const ChapterRow = memo(function ChapterRow({
  cap,
  displayTitle,
  isDrive,
  fallbackThumb,
  watched,
  prog,
  reported,
  onPlayChapter,
  onReportChapter,
}) {
  const progTime = Number(prog?.time) || 0;
  const progDur = Number(prog?.duration) || 0;
  const hasProgress = progTime >= 1;
  const progressPct = hasProgress
    ? prog?.percentage !== undefined
      ? Math.min(100, Math.max(3, Math.round(Number(prog.percentage) || 0)))
      : progDur > 0
      ? Math.min(100, Math.max(3, Math.round((progTime / progDur) * 100)))
      : 5
    : watched
    ? 100
    : 0;
  const thumbSrc = cap.imagen_url || cap.thumbnail_url || fallbackThumb;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onPlayChapter(cap)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onPlayChapter(cap);
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`ka-chapter-perf w-full text-left p-3.5 rounded-2xl bg-[#0A0A0A] hover:bg-white/5 border transition-colors cursor-pointer select-none ${
        watched
          ? 'border-emerald-500/25 opacity-85 hover:opacity-100'
          : hasProgress
          ? 'border-rose-500/35'
          : 'border-white/5 hover:border-rose-500/30'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-24 h-14 rounded-xl bg-[#161616] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
            {thumbSrc && (
              <img
                src={thumbSrc}
                alt={displayTitle}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover opacity-75"
              />
            )}
            <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
              {watched ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 drop-shadow" />
              ) : (
                <span className="w-7 h-7 rounded-full bg-black/75 border border-white/25 text-white flex items-center justify-center">
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </span>
              )}
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium text-zinc-100 truncate">{displayTitle}</p>
            </div>
            <p className="text-[11px] text-zinc-500 truncate">
              {isDrive ? 'Google Drive Preview' : 'Reproductor HD'}
              {cap.duracion ? ` · ${cap.duracion}` : ''}
              {hasProgress ? ` · Reanudar ${formatMinuteLabel(progTime)}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => onReportChapter(e, cap)}
            title={reported ? 'Reporte enviado' : 'Reportar capítulo caído'}
            className={`p-1.5 rounded-lg border transition-colors ${
              reported
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                : 'bg-white/5 border-white/10 text-zinc-500 hover:text-rose-400 hover:border-rose-500/30'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
          </button>
          <span
            className={`text-[11px] font-semibold ${
              watched ? 'text-emerald-400' : hasProgress ? 'text-rose-400' : 'text-zinc-400'
            }`}
          >
            {hasProgress ? 'Reanudar' : watched ? 'Visto' : 'Ver'}
          </span>
        </div>
      </div>
      {(hasProgress || watched) && progressPct > 0 && (
        <div className="mt-2.5 h-1 w-full rounded-full bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full ${
              watched && !hasProgress ? 'bg-emerald-500/80' : 'bg-red-600'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}
    </div>
  );
});

export default function TitleDetailModal({
  item,
  chapters,
  loadingChapters,
  isWatchlisted,
  relatedTitles = [],
  watchedChapters = {},
  chapterProgress = {},
  onClose,
  onToggleWatchlist,
  onPlayChapter,
  onSelectTitle,
}) {
  const [copiedShare, setCopiedShare] = useState(false);
  const [reportedCapIds, setReportedCapIds] = useState({});
  const [selectedSeason, setSelectedSeason] = useState('Temporada 1');
  const [chapterQuery, setChapterQuery] = useState('');
  const [reverseOrder, setReverseOrder] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(CHAPTER_BATCH_SIZE);
  const loadMoreRef = useRef(null);

  const handleReportChapter = useCallback(
    async (e, cap) => {
      e.stopPropagation();
      if (!item) return;
      const key = String(cap.id);
      let alreadyReported = false;
      setReportedCapIds((prev) => {
        if (prev[key]) {
          alreadyReported = true;
          return prev;
        }
        return { ...prev, [key]: true };
      });
      if (alreadyReported || String(item.id).startsWith('demo-')) return;

      try {
        await supabase.from('reportes_capitulos').insert({
          catalogo_id: item.id,
          capitulo_id: cap.id,
          anime_titulo: item.titulo || 'Anime',
          capitulo_numero: Number(cap.numero) || 1,
          motivo: 'Video no carga o enlace caído',
        });
      } catch {}
    },
    [item]
  );

  const preparedChapters = useMemo(() => {
    const titleStr = item?.titulo || '';
    return chapters.map((cap, index) => ({
      cap,
      seasonKey: String(cap.temporada || 'Temporada 1').trim(),
      displayTitle: formatChapterDisplayTitle(cap, titleStr, index + 1),
      isDrive: parseVideoSource(cap.video_url).isDrive,
    }));
  }, [chapters, item?.titulo]);

  const seasons = useMemo(() => {
    const set = new Set();
    preparedChapters.forEach((entry) => set.add(entry.seasonKey));
    const list = Array.from(set);
    list.sort((a, b) => {
      const orderA = getSeasonOrderValue(a);
      const orderB = getSeasonOrderValue(b);
      if (orderA !== orderB) return orderA - orderB;
      return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    });
    return list.length > 0 ? list : ['Temporada 1'];
  }, [preparedChapters]);

  useEffect(() => {
    if (seasons.length > 0 && !seasons.includes(selectedSeason)) {
      setSelectedSeason(seasons[0]);
    }
  }, [seasons, selectedSeason]);

  useEffect(() => {
    setVisibleLimit(CHAPTER_BATCH_SIZE);
  }, [item?.id, selectedSeason, chapterQuery, reverseOrder]);

  useEffect(() => {
    setChapterQuery('');
    setReverseOrder(false);
  }, [item?.id]);

  const visibleChapters = useMemo(() => {
    let base =
      seasons.length <= 1
        ? preparedChapters
        : preparedChapters.filter((entry) => entry.seasonKey === selectedSeason);

    const q = chapterQuery.trim().toLowerCase();
    if (q) {
      base = base.filter(
        (entry) =>
          entry.displayTitle.toLowerCase().includes(q) ||
          String(entry.cap.numero || '').includes(q)
      );
    }

    if (reverseOrder) {
      return [...base].reverse();
    }
    return base;
  }, [preparedChapters, seasons, selectedSeason, chapterQuery, reverseOrder]);

  const displayedChapters = useMemo(
    () =>
      visibleChapters.length > visibleLimit
        ? visibleChapters.slice(0, visibleLimit)
        : visibleChapters,
    [visibleChapters, visibleLimit]
  );

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || visibleChapters.length <= visibleLimit) return undefined;
    if (typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleLimit((prev) => prev + CHAPTER_BATCH_SIZE);
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleChapters.length, visibleLimit]);

  useEffect(() => {
    if (!item) return undefined;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [item]);

  if (!item) return null;

  async function handleShareTitle() {
    const shareUrl = window.location.origin + window.location.pathname;
    const shareText = `Mira "${item.titulo}"${item.genero ? ` (${item.genero})` : ''} en KronoAnime:`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: item.titulo,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // Usuario canceló o falló, continuar a portapapeles
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2200);
    } catch {}
  }

  const fallbackThumb = item.banner_url || item.imagen_url;
  const watchedCount = chapters.reduce(
    (acc, cap) => acc + (watchedChapters?.[String(cap.id)] ? 1 : 0),
    0
  );
  const seriesProgressPct =
    chapters.length > 0 ? Math.round((watchedCount / chapters.length) * 100) : 0;
  const primaryChapter =
    chapters.find((cap) => Number(chapterProgress?.[String(cap.id)]?.time) >= 1) ||
    chapters.find((cap) => !watchedChapters?.[String(cap.id)]) ||
    chapters[0] ||
    null;
  const hasSavedResume = Boolean(
    primaryChapter && Number(chapterProgress?.[String(primaryChapter.id)]?.time) >= 1
  );

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] bg-[#161616] border border-white/10 rounded-t-2xl sm:rounded-2xl overflow-hidden flex flex-col shadow-2xl"
      >
        <div className="relative h-56 sm:h-64 bg-[#0A0A0A] shrink-0 overflow-hidden">
          {fallbackThumb && (
            <img
              src={fallbackThumb}
              alt={item.titulo}
              decoding="async"
              className="w-full h-full object-cover opacity-40"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#161616] via-[#161616]/75 to-black/35" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-black/75 border border-white/15 text-zinc-200 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-3">
            <div className="flex items-end gap-3.5 min-w-0">
              {item.imagen_url && (
                <img
                  src={item.imagen_url}
                  alt={item.titulo}
                  decoding="async"
                  className="hidden sm:block w-20 h-28 rounded-xl object-cover border border-white/15 shadow-xl shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-red-600/25 border border-red-500/40 text-red-300">
                    HD
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/10 text-zinc-200">
                    {item.tipo}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/15 text-amber-300">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    {item.calificacion ? Number(item.calificacion).toFixed(1) : 'N/A'}
                  </span>
                  {item.anio && <span className="text-xs text-zinc-300">{item.anio}</span>}
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white leading-tight truncate">
                  {item.titulo}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleShareTitle}
                aria-label="Compartir anime"
                className="px-3 py-2 rounded-xl text-xs font-medium border bg-[#0A0A0A]/80 border-white/15 text-zinc-200 hover:bg-white/10 flex items-center gap-1.5 transition-colors"
              >
                {copiedShare ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copiado</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Compartir</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onToggleWatchlist(item.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                  isWatchlisted
                    ? 'bg-rose-600/25 border-rose-500/40 text-rose-200'
                    : 'bg-[#0A0A0A]/80 border-white/15 text-zinc-200 hover:bg-white/10'
                }`}
              >
                {isWatchlisted ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                {isWatchlisted ? 'En Mi Lista' : 'Mi Lista'}
              </button>
            </div>
          </div>
        </div>

        <div className="p-5 overflow-y-auto overscroll-contain space-y-5">
          {primaryChapter && (
            <button
              type="button"
              onClick={() => onPlayChapter(primaryChapter)}
              className="w-full py-2.5 rounded-md bg-white hover:bg-zinc-200 text-black text-sm font-extrabold flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              {hasSavedResume
                ? `Reanudar Ep. ${primaryChapter.numero || 1}`
                : `Reproducir Ep. ${primaryChapter.numero || 1}`}
            </button>
          )}

          {item.genero && (
            <p className="text-xs font-medium text-rose-400">{item.genero}</p>
          )}

          {item.descripcion && (
            <p className="text-sm text-zinc-300 leading-relaxed">{item.descripcion}</p>
          )}

          <div>
            <div className="space-y-2.5 mb-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">Capítulos disponibles</h3>
                <span className="text-xs text-zinc-500">
                  {loadingChapters && chapters.length === 0
                    ? 'Cargando...'
                    : seasons.length > 1
                    ? `${visibleChapters.length} de ${chapters.length} ${chapters.length === 1 ? 'capítulo' : 'capítulos'}`
                    : `${chapters.length} ${chapters.length === 1 ? 'capítulo' : 'capítulos'}`}
                </span>
              </div>

              {chapters.length > 0 && watchedCount > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Progreso de la serie</span>
                    <span className="text-zinc-200 font-semibold">
                      {watchedCount} / {chapters.length} vistos ({seriesProgressPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#E50914] transition-all"
                      style={{ width: `${seriesProgressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {chapters.length > 5 && (
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={chapterQuery}
                      onChange={(e) => setChapterQuery(e.target.value)}
                      placeholder="Buscar episodio (ej. 12)..."
                      className="w-full bg-[#0A0A0A] border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/30"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setReverseOrder((prev) => !prev)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0A0A0A] hover:bg-white/5 border border-white/10 text-[11px] font-semibold text-zinc-300 inline-flex items-center gap-1 shrink-0 transition"
                  >
                    <ArrowUpDown className="w-3 h-3" />
                    {reverseOrder ? 'Último → 1' : '1 → Último'}
                  </button>
                </div>
              )}

              {seasons.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {seasons.map((season) => (
                    <button
                      key={season}
                      type="button"
                      onClick={() => setSelectedSeason(season)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors shrink-0 ${
                        selectedSeason === season
                          ? 'bg-rose-600 text-white border-rose-500'
                          : 'bg-[#0A0A0A] text-zinc-400 border-white/10 hover:text-white'
                      }`}
                    >
                      {season}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {loadingChapters && chapters.length === 0 ? (
              <div className="space-y-2">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-14 rounded-2xl bg-[#0A0A0A] border border-white/5 animate-pulse"
                  />
                ))}
              </div>
            ) : chapters.length === 0 ? (
              <div className="rounded-2xl bg-[#0A0A0A] border border-white/5 p-5 text-center text-xs text-zinc-500">
                Aún no hay capítulos registrados para este título.
              </div>
            ) : (
              <div className="space-y-2">
                {displayedChapters.map((entry, index) => (
                  <ChapterRow
                    key={entry.cap.id || index}
                    cap={entry.cap}
                    displayTitle={entry.displayTitle}
                    isDrive={entry.isDrive}
                    fallbackThumb={fallbackThumb}
                    watched={Boolean(watchedChapters?.[String(entry.cap.id)])}
                    prog={chapterProgress?.[String(entry.cap.id)]}
                    reported={Boolean(reportedCapIds[String(entry.cap.id)])}
                    onPlayChapter={onPlayChapter}
                    onReportChapter={handleReportChapter}
                  />
                ))}

                {visibleChapters.length > visibleLimit && (
                  <div ref={loadMoreRef} className="pt-2 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((prev) => prev + CHAPTER_BATCH_SIZE)}
                      className="px-4 py-2 rounded-xl bg-[#0A0A0A] hover:bg-white/5 border border-white/10 text-xs font-semibold text-zinc-300 transition-colors"
                    >
                      Mostrar más capítulos ({visibleChapters.length - visibleLimit} restantes)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {relatedTitles.length > 0 && onSelectTitle && (
            <div className="border-t border-white/10 pt-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-white">Más títulos similares</h3>
              <div className="grid grid-cols-3 gap-2.5">
                {relatedTitles.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSelectTitle(rel)}
                    className="text-left group bg-[#0A0A0A] border border-white/10 hover:border-white/25 rounded-lg overflow-hidden transition-colors"
                  >
                    <div className="aspect-[2/3] w-full bg-[#242424] overflow-hidden">
                      {rel.imagen_url && (
                        <img
                          src={rel.imagen_url}
                          alt={rel.titulo}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          className="w-full h-full object-cover pointer-events-none select-none"
                        />
                      )}
                    </div>
                    <p className="p-1.5 text-[11px] font-medium text-zinc-200 line-clamp-1">
                      {rel.titulo}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
