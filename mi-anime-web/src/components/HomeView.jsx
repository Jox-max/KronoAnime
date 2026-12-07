import { memo, useEffect, useRef, useState } from 'react';
import { ChevronDown, Play, Shuffle, X } from 'lucide-react';
import FeaturedBanner from './FeaturedBanner';
import TitleCard from './TitleCard';
import { formatChapterDisplayTitle } from '../lib/videoUtils';

const SKELETON_CARDS = [1, 2, 3, 4, 5, 6];
const SKELETON_CAROUSEL = [1, 2, 3, 4];

function HomeSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando catálogo">
      <div
        className="w-full rounded-2xl min-h-[380px] sm:min-h-[430px] border border-white/5"
        style={{ backgroundColor: '#333' }}
      />

      <div className="space-y-2.5">
        <div className="h-4 w-36 rounded" style={{ backgroundColor: '#333' }} />
        <div className="flex flex-nowrap gap-2.5 overflow-hidden">
          {SKELETON_CAROUSEL.map((n) => (
            <div key={n} className="w-28 sm:w-32 shrink-0 space-y-2">
              <div
                className="aspect-[2/3] w-full rounded-lg"
                style={{ backgroundColor: '#333' }}
              />
              <div className="h-3 w-4/5 rounded" style={{ backgroundColor: '#333' }} />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="h-4 w-40 rounded" style={{ backgroundColor: '#333' }} />
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {SKELETON_CARDS.map((n) => (
            <div key={n} className="space-y-2">
              <div
                className="aspect-[2/3] w-full rounded-lg"
                style={{ backgroundColor: '#333' }}
              />
              <div className="h-3 w-4/5 rounded" style={{ backgroundColor: '#333' }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function HomeView({
  liveAppConfig,
  searchQuery,
  displayName,
  featuredItem,
  featuredItems = [],
  watchlistSet,
  isDataSaver,
  continueWatching,
  catalogById,
  chapterProgress,
  trendingItems,
  recommendedItems = [],
  movieItems,
  recentReleases,
  sortBy,
  typeFilter,
  genreFilter,
  availableGenres,
  loadingCatalog,
  filteredCatalogCount,
  displayedCatalog,
  hasMoreCatalog,
  initialScrollY,
  onSaveScrollY,
  onOpenTitle,
  onPlayFeatured,
  onPlayRandom,
  onToggleWatchlist,
  onRemoveContinueWatching,
  onChangeSortBy,
  onChangeTypeFilter,
  onChangeGenreFilter,
  onLoadMoreCatalog,
  onOpenRequestSupport,
}) {
  const [showCategories, setShowCategories] = useState(false);
  const sentinelRef = useRef(null);
  const onLoadMoreRef = useRef(onLoadMoreCatalog);
  const initialScrollYRef = useRef(initialScrollY);
  const onSaveScrollYRef = useRef(onSaveScrollY);

  useEffect(() => {
    onLoadMoreRef.current = onLoadMoreCatalog;
  }, [onLoadMoreCatalog]);

  useEffect(() => {
    onSaveScrollYRef.current = onSaveScrollY;
  }, [onSaveScrollY]);

  useEffect(() => {
    let rafId = 0;
    if (typeof window !== 'undefined' && initialScrollYRef.current > 0) {
      rafId = window.requestAnimationFrame(() => {
        window.scrollTo(0, initialScrollYRef.current);
      });
    }
    return () => {
      if (rafId && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafId);
      }
      if (typeof window !== 'undefined' && onSaveScrollYRef.current) {
        onSaveScrollYRef.current(window.scrollY || 0);
      }
    };
  }, []);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMoreCatalog || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMoreRef.current?.();
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMoreCatalog]);

  const remainingCount = Math.max(0, filteredCatalogCount - displayedCatalog.length);

  return (
    <div className="space-y-5">
      {liveAppConfig?.banner_activo && liveAppConfig?.banner_texto && (
        <div className="rounded-lg bg-rose-500/15 border border-rose-500/35 px-3.5 py-2 text-xs font-medium text-white flex items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-rose-600 text-[10px] font-bold uppercase shrink-0">
            Aviso
          </span>
          <span className="truncate">{liveAppConfig.banner_texto}</span>
        </div>
      )}

      {/* Barra de navegación rápida estilo Netflix (Series / Películas / Categorías) */}
      {!searchQuery && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'Todos', label: 'Todo' },
              { id: 'Anime', label: 'Series' },
              { id: 'Película', label: 'Películas' },
            ].map((pill) => {
              const active = typeFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => onChangeTypeFilter(pill.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-white text-black border-white'
                      : 'bg-transparent text-zinc-200 border-white/25 hover:border-white/50'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}

            {availableGenres.length > 1 && (
              <button
                type="button"
                onClick={() => setShowCategories((prev) => !prev)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors inline-flex items-center gap-1 ${
                  genreFilter !== 'Todos' || showCategories
                    ? 'bg-white/15 text-white border-white/50'
                    : 'bg-transparent text-zinc-200 border-white/25 hover:border-white/50'
                }`}
              >
                {genreFilter !== 'Todos' ? genreFilter : 'Categorías'}
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            )}

            {onPlayRandom && (
              <button
                type="button"
                onClick={onPlayRandom}
                className="px-3 py-1.5 rounded-full text-xs font-semibold border border-rose-500/40 bg-rose-600/15 text-rose-300 hover:bg-rose-600/25 transition-colors inline-flex items-center gap-1"
              >
                <Shuffle className="w-3 h-3" />
                Sorpréndeme
              </button>
            )}

            <span className="ml-auto text-[11px] text-zinc-400 hidden sm:inline truncate">
              Hola, <strong className="text-zinc-200">{displayName}</strong>
            </span>
          </div>

          {showCategories && availableGenres.length > 1 && (
            <div className="flex flex-nowrap items-center gap-1.5 ka-h-scroll pb-0.5 no-scrollbar -mx-4 px-4 pr-8">
              {availableGenres.map((genre) => (
                <button
                  key={`top-cat-${genre}`}
                  type="button"
                  onClick={() => {
                    onChangeGenreFilter(genre);
                    setShowCategories(false);
                  }}
                  style={{ touchAction: 'pan-x pan-y' }}
                  className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-colors shrink-0 ${
                    genreFilter === genre
                      ? 'bg-rose-600 text-white border-rose-500'
                      : 'bg-[#161616] text-zinc-300 border-white/15 hover:text-white'
                  }`}
                >
                  {genre}
                </button>
              ))}
              <span className="w-2 shrink-0" aria-hidden="true" />
            </div>
          )}
        </div>
      )}

      {loadingCatalog && !featuredItem && filteredCatalogCount === 0 ? (
        <HomeSkeleton />
      ) : (
        <>
          {/* Saludo estilo Netflix App UI */}
          {!searchQuery && (
            <div className="pt-1 pb-0.5">
              <p className="text-xs font-medium text-zinc-500">Good Morning,</p>
              <h1 className="text-2xl font-black tracking-tight text-zinc-900 leading-tight">
                {displayName || 'KronoUser'}
              </h1>
              <p className="text-xs text-zinc-400 mt-0.5">What&apos;s your next story?</p>
            </div>
          )}

          {/* Tarjeta protagonista Hero estilo Netflix */}
          {!searchQuery && (featuredItems.length > 0 || featuredItem) && (
            <FeaturedBanner
              item={featuredItem}
              items={featuredItems}
              watchlistSet={watchlistSet}
              isDataSaver={isDataSaver}
              onOpen={onOpenTitle}
              onPlay={onPlayFeatured}
              onToggleWatchlist={onToggleWatchlist}
            />
          )}

          {/* Carrusel Continuar viendo */}
          {!searchQuery && continueWatching?.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-zinc-900 tracking-tight">
                  Continuar viendo para {displayName}
                </h3>
              </div>
              <div className="flex flex-nowrap gap-2.5 ka-h-scroll pb-1 no-scrollbar -mx-4 px-4 pr-8">
                {continueWatching.map((entry) => {
                  const animeObj = catalogById.get(String(entry.animeId));
                  const chapProg = chapterProgress?.[String(entry.chapterId)];
                  const progTime = Number(chapProg?.time) || 0;
                  const progPct =
                    progTime >= 1
                      ? chapProg?.percentage !== undefined
                        ? Math.min(100, Math.max(4, Math.round(Number(chapProg.percentage) || 0)))
                        : chapProg?.duration > 0
                        ? Math.min(100, Math.max(4, Math.round((progTime / chapProg.duration) * 100)))
                        : 8
                      : 0;
                  const minsLabel =
                    progTime >= 1
                      ? `${String(Math.floor(progTime / 60)).padStart(2, '0')}:${String(Math.floor(progTime % 60)).padStart(2, '0')}`
                      : '';
                  return (
                    <div
                      key={entry.animeId}
                      className="relative w-36 sm:w-40 shrink-0 bg-[#161616] border border-white/10 rounded-lg overflow-hidden"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (animeObj) {
                            onOpenTitle(animeObj, { autoPlayChapterId: entry.chapterId });
                          }
                        }}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && animeObj) {
                            e.preventDefault();
                            onOpenTitle(animeObj, { autoPlayChapterId: entry.chapterId });
                          }
                        }}
                        style={{ touchAction: 'pan-x pan-y' }}
                        className="w-full text-left block cursor-pointer"
                      >
                        <div className="relative h-24 bg-[#242424]">
                          {(animeObj?.banner_url || animeObj?.imagen_url || entry.poster) && (
                            <img
                              src={animeObj?.banner_url || animeObj?.imagen_url || entry.poster}
                              alt={entry.title}
                              loading="lazy"
                              decoding="async"
                              draggable={false}
                              className="w-full h-full object-cover opacity-80 pointer-events-none select-none"
                            />
                          )}
                          <div className="absolute inset-0 bg-black/25 flex items-center justify-center pointer-events-none">
                            <span className="w-9 h-9 rounded-full bg-black/65 border border-white/80 text-white flex items-center justify-center">
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            </span>
                          </div>
                          <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-white pointer-events-none">
                            Ep. {entry.chapterNumber}{minsLabel ? ` · ${minsLabel}` : ''}
                          </span>
                          {progPct > 0 && (
                            <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/25 pointer-events-none">
                              <div className="h-full bg-[#E50914]" style={{ width: `${progPct}%` }} />
                            </div>
                          )}
                        </div>
                        <div className="p-2">
                          <p className="text-xs font-semibold text-white truncate">{entry.title}</p>
                          <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                            {formatChapterDisplayTitle(
                              { numero: entry.chapterNumber, titulo: entry.chapterTitle },
                              entry.title,
                              entry.chapterNumber
                            )}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Quitar del historial"
                        style={{ touchAction: 'pan-x pan-y' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveContinueWatching(entry.animeId);
                        }}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 text-zinc-300 hover:text-white flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
                <div className="w-2 shrink-0" aria-hidden="true" />
              </div>
            </section>
          )}

          {/* Carrusel horizontal Top 10 estilo Netflix */}
          {!searchQuery && trendingItems.length > 1 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-zinc-900 tracking-tight">
                  Top 10 en KronoAnimes
                </h3>
                <button
                  type="button"
                  onClick={() => onChangeSortBy('rating')}
                  className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
                >
                  Ver todo ›
                </button>
              </div>
              <div className="flex flex-nowrap gap-3 ka-h-scroll pb-1 no-scrollbar -mx-4 px-4 pr-8">
                {trendingItems.map((item, idx) => (
                  <div
                    key={`trend-${item.id}`}
                    className="relative flex items-end shrink-0 pl-5"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute left-0 bottom-1 z-10 text-[52px] font-black leading-none text-black drop-shadow-[0_0_2px_rgba(255,255,255,0.9)]"
                      style={{ WebkitTextStroke: '1.5px rgba(255,255,255,0.85)' }}
                    >
                      {idx + 1}
                    </span>
                    <div className="w-28 sm:w-32 shrink-0">
                      <TitleCard
                        item={item}
                        isWatchlisted={watchlistSet.has(String(item.id))}
                        isDataSaver={isDataSaver}
                        onOpen={onOpenTitle}
                        onToggleWatchlist={onToggleWatchlist}
                      />
                    </div>
                  </div>
                ))}
                <div className="w-2 shrink-0" aria-hidden="true" />
              </div>
            </section>
          )}

          {/* Carrusel horizontal Recomendado para ti */}
          {!searchQuery && recommendedItems.length > 1 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-zinc-900 tracking-tight">
                  Recomendado para ti
                </h3>
                <span className="text-[11px] text-zinc-500">Según tus gustos</span>
              </div>
              <div className="flex flex-nowrap gap-2.5 ka-h-scroll pb-1 no-scrollbar -mx-4 px-4 pr-8">
                {recommendedItems.map((item) => (
                  <div key={`rec-${item.id}`} className="w-28 sm:w-32 shrink-0">
                    <TitleCard
                      item={item}
                      isWatchlisted={watchlistSet.has(String(item.id))}
                      isDataSaver={isDataSaver}
                      onOpen={onOpenTitle}
                      onToggleWatchlist={onToggleWatchlist}
                    />
                  </div>
                ))}
                <div className="w-2 shrink-0" aria-hidden="true" />
              </div>
            </section>
          )}

          {/* Carrusel horizontal Películas */}
          {!searchQuery && movieItems.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-zinc-900 tracking-tight">Películas</h3>
                <button
                  type="button"
                  onClick={() => onChangeTypeFilter('Película')}
                  className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
                >
                  Ver todo ›
                </button>
              </div>
              <div className="flex flex-nowrap gap-2.5 ka-h-scroll pb-1 no-scrollbar -mx-4 px-4 pr-8">
                {movieItems.map((item) => (
                  <div key={`movie-${item.id}`} className="w-28 sm:w-32 shrink-0">
                    <TitleCard
                      item={item}
                      isWatchlisted={watchlistSet.has(String(item.id))}
                      isDataSaver={isDataSaver}
                      onOpen={onOpenTitle}
                      onToggleWatchlist={onToggleWatchlist}
                    />
                  </div>
                ))}
                <div className="w-2 shrink-0" aria-hidden="true" />
              </div>
            </section>
          )}

          {/* Carrusel horizontal Estrenos recientes */}
          {!searchQuery && recentReleases.length > 1 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-zinc-900 tracking-tight">Estrenos recientes</h3>
                <button
                  type="button"
                  onClick={() => onChangeSortBy('recientes')}
                  className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
                >
                  Ver todo ›
                </button>
              </div>
              <div className="flex flex-nowrap gap-2.5 ka-h-scroll pb-1 no-scrollbar -mx-4 px-4 pr-8">
                {recentReleases.map((item) => (
                  <div key={`recent-${item.id}`} className="w-28 sm:w-32 shrink-0">
                    <TitleCard
                      item={item}
                      isWatchlisted={watchlistSet.has(String(item.id))}
                      isDataSaver={isDataSaver}
                      onOpen={onOpenTitle}
                      onToggleWatchlist={onToggleWatchlist}
                    />
                  </div>
                ))}
                <div className="w-2 shrink-0" aria-hidden="true" />
              </div>
            </section>
          )}

          {/* Filtros y catálogo completo */}
          <section className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white tracking-tight">Explorar catálogo</h3>
              <select
                value={sortBy}
                onChange={(e) => onChangeSortBy(e.target.value)}
                aria-label="Ordenar catálogo"
                className="px-2.5 py-1.5 rounded-lg bg-[#161616] border border-white/10 text-[11px] font-medium text-zinc-300 focus:outline-none"
              >
                <option value="recientes">Recientes</option>
                <option value="rating">Mejor puntuación</option>
                <option value="az">A - Z</option>
              </select>
            </div>

            <div className="flex flex-nowrap items-center gap-1.5 ka-h-scroll no-scrollbar -mx-4 px-4 pr-8">
              {['Todos', 'Anime', 'Película'].map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => onChangeTypeFilter(filter)}
                  style={{ touchAction: 'pan-x pan-y' }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors shrink-0 ${
                    typeFilter === filter
                      ? 'bg-white text-black border-white'
                      : 'bg-[#161616] text-zinc-400 border-white/15 hover:text-white'
                  }`}
                >
                  {filter}
                </button>
              ))}
              <span className="w-2 shrink-0" aria-hidden="true" />
            </div>

            {availableGenres.length > 1 && (
              <div className="flex flex-nowrap items-center gap-1.5 ka-h-scroll pb-0.5 no-scrollbar -mx-4 px-4 pr-8">
                {availableGenres.map((genre) => (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => onChangeGenreFilter(genre)}
                    style={{ touchAction: 'pan-x pan-y' }}
                    className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-colors shrink-0 ${
                      genreFilter === genre
                        ? 'bg-rose-600 text-white border-rose-500'
                        : 'bg-[#161616] text-zinc-400 border-white/10 hover:text-zinc-200'
                    }`}
                  >
                    {genre}
                  </button>
                ))}
                <span className="w-2 shrink-0" aria-hidden="true" />
              </div>
            )}

            {filteredCatalogCount === 0 ? (
              <div className="bg-[#161616] border border-white/10 rounded-xl p-8 text-center space-y-3">
                <p className="text-sm text-zinc-400">
                  No se encontraron títulos con ese criterio.
                </p>
                <button
                  type="button"
                  onClick={onOpenRequestSupport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white transition-colors"
                >
                  Pedir Anime / Reportar Problema
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
                  {displayedCatalog.map((item) => (
                    <TitleCard
                      key={item.id}
                      item={item}
                      isWatchlisted={watchlistSet.has(String(item.id))}
                      isDataSaver={isDataSaver}
                      onOpen={onOpenTitle}
                      onToggleWatchlist={onToggleWatchlist}
                    />
                  ))}
                </div>
                {hasMoreCatalog && (
                  <div ref={sentinelRef} className="pt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={onLoadMoreCatalog}
                      className="px-4 py-2 rounded-lg bg-[#161616] hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-300 transition-colors"
                    >
                      Cargar más ({remainingCount} restantes)
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default memo(HomeView);
