import { memo, useState } from 'react';
import { Bookmark, Check, Film, Star } from 'lucide-react';

function TitleCard({ item, isWatchlisted, isDataSaver = false, onOpen, onToggleWatchlist }) {
  const [imgError, setImgError] = useState(false);

  return (
    <article
      onClick={() => onOpen(item)}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: 'pan-x pan-y' }}
      className="ka-card-perf group cursor-pointer bg-[#141414] border border-white/10 hover:border-rose-500/40 rounded-xl overflow-hidden transition-all duration-200 hover:shadow-lg hover:shadow-black/70 active:scale-[0.98] flex flex-col select-none"
    >
      <div className="relative aspect-[2/3] w-full bg-[#242424] overflow-hidden">
        {item.imagen_url && !imgError ? (
          <img
            src={item.imagen_url}
            alt={item.titulo}
            loading="lazy"
            decoding="async"
            draggable={false}
            fetchPriority={isDataSaver ? 'low' : 'auto'}
            onError={() => setImgError(true)}
            className="w-full h-full object-cover pointer-events-none select-none transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-zinc-600 p-3 text-center">
            <Film className="w-8 h-8" />
            <span className="text-[10px] font-medium line-clamp-2">{item.titulo}</span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30 pointer-events-none" />

        {/* Marca estilo Netflix K */}
        <span className="absolute top-1.5 left-1.5 font-black text-xs leading-none text-[#E50914] drop-shadow pointer-events-none">
          K
        </span>

        {/* Botón Guardar en Mi Lista */}
        <button
          type="button"
          aria-label={isWatchlisted ? 'Quitar de Mi Lista' : 'Guardar en Mi Lista'}
          style={{ touchAction: 'pan-x pan-y' }}
          onClick={(e) => {
            e.stopPropagation();
            onToggleWatchlist(item.id);
          }}
          className={`absolute top-1.5 right-1.5 w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
            isWatchlisted
              ? 'bg-rose-600 border-rose-400/50 text-white'
              : 'bg-black/65 border-white/10 text-zinc-200 hover:text-white'
          }`}
        >
          {isWatchlisted ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
        </button>

        {/* Calificación inferior */}
        <div className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-semibold text-amber-300 pointer-events-none">
          <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
          {item.calificacion ? Number(item.calificacion).toFixed(1) : 'HD'}
        </div>
      </div>

      <div className="p-2 flex-1 flex flex-col justify-between gap-0.5">
        <h3 className="text-xs font-medium text-zinc-100 line-clamp-1 leading-snug">
          {item.titulo}
        </h3>
        <p className="text-[10px] text-zinc-500 truncate">
          {[item.anio, item.tipo || 'Anime'].filter(Boolean).join(' · ')}
        </p>
      </div>
    </article>
  );
}

function areTitleCardPropsEqual(prev, next) {
  return (
    prev.isWatchlisted === next.isWatchlisted &&
    prev.isDataSaver === next.isDataSaver &&
    prev.onOpen === next.onOpen &&
    prev.onToggleWatchlist === next.onToggleWatchlist &&
    prev.item?.id === next.item?.id &&
    prev.item?.imagen_url === next.item?.imagen_url &&
    prev.item?.titulo === next.item?.titulo &&
    prev.item?.calificacion === next.item?.calificacion &&
    prev.item?.tipo === next.item?.tipo &&
    prev.item?.anio === next.item?.anio &&
    prev.item?.genero === next.item?.genero
  );
}

export default memo(TitleCard, areTitleCardPropsEqual);
