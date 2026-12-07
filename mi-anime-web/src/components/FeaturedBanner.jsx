import { memo, useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Info, Play, Plus } from 'lucide-react';

function FeaturedBanner({
  item,
  items = [],
  watchlistSet,
  isWatchlisted = false,
  isDataSaver = false,
  onOpen,
  onPlay,
  onToggleWatchlist,
}) {
  const slides = items.length > 0 ? items : item ? [item] : [];
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (activeIndex >= slides.length) {
      setActiveIndex(0);
    }
  }, [slides.length, activeIndex]);

  if (slides.length === 0) return null;

  const current = slides[activeIndex] || slides[0];
  const currentWatchlisted = watchlistSet
    ? watchlistSet.has(String(current.id))
    : isWatchlisted;

  const imageSrc = isDataSaver
    ? current.imagen_url || current.banner_url
    : current.banner_url || current.imagen_url;

  const primaryGenres = current.genero
    ? current.genero
        .split(/[,·/|]/)
        .map((g) => g.trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(' · ')
    : '';

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  return (
    <div className="w-full select-none">
      <section
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => onOpen(current)}
        className="relative w-full overflow-hidden rounded-3xl bg-zinc-900 shadow-xl min-h-[370px] sm:min-h-[420px] flex items-end cursor-pointer"
      >
        {imageSrc && (
          <img
            src={imageSrc}
            alt={current.titulo}
            decoding="async"
            draggable={false}
            fetchPriority={isDataSaver ? 'low' : 'high'}
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent pointer-events-none" />

        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePrev();
              }}
              aria-label="Destacado anterior"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 text-white flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleNext();
              }}
              aria-label="Siguiente destacado"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 text-white flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}

        <div className="relative z-10 w-full px-5 sm:px-7 pb-5 pt-16 flex flex-col items-start text-left space-y-2">
          <div className="inline-flex items-center gap-1.5">
            <span className="font-black text-sm leading-none text-[#E50914]">K</span>
            <span className="text-[10px] font-bold uppercase tracking-[0.26em] text-zinc-200">
              {current.tipo || 'SERIES'}
            </span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight text-white leading-[1.04] max-w-md drop-shadow">
            {current.titulo}
          </h2>

          {(current.descripcion || primaryGenres) && (
            <p className="text-xs text-zinc-200/90 line-clamp-1 max-w-md">
              {current.descripcion || primaryGenres}
            </p>
          )}

          <div className="w-full flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPlay ? onPlay(current) : onOpen(current);
              }}
              className="flex-1 max-w-[160px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs sm:text-sm font-bold transition-colors shadow"
            >
              <Play className="w-4 h-4 fill-current" />
              Play
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleWatchlist(current.id);
              }}
              className="flex-1 max-w-[160px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              {currentWatchlisted ? (
                <Check className="w-4 h-4 text-white" />
              ) : (
                <Plus className="w-4 h-4 text-white" />
              )}
              {currentWatchlisted ? 'My List' : 'My List'}
            </button>
          </div>
        </div>
      </section>

      {slides.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 mt-3">
          {slides.map((sl, idx) => (
            <button
              key={sl.id || idx}
              type="button"
              aria-label={`Ver destacado ${idx + 1}`}
              onClick={() => setActiveIndex(idx)}
              className={`h-1.5 rounded-full transition-all ${
                idx === activeIndex ? 'w-5 bg-[#E50914]' : 'w-1.5 bg-zinc-300'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default memo(FeaturedBanner);
