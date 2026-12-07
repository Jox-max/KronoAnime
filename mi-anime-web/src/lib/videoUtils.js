export function parseVideoSource(rawUrl) {
  const url = (rawUrl || '').trim();
  if (!url) {
    return {
      isValid: false,
      isDrive: false,
      isDirectVideo: false,
      driveId: null,
      embedUrl: '',
      originalUrl: '',
    };
  }

  // 1. Google Drive
  const filePathMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  const queryIdMatch = url.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i);
  const driveId = filePathMatch?.[1] || queryIdMatch?.[1] || null;

  if (driveId) {
    return {
      isValid: true,
      isDrive: true,
      isDirectVideo: false,
      driveId,
      embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
      originalUrl: url,
    };
  }

  // 2. YouTube (normal, youtu.be, shorts, embed)
  const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i);
  if (ytMatch && ytMatch[1]) {
    return {
      isValid: true,
      isDrive: false,
      isDirectVideo: false,
      driveId: null,
      embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0`,
      originalUrl: url,
    };
  }

  // 3. Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      isValid: true,
      isDrive: false,
      isDirectVideo: false,
      driveId: null,
      embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}`,
      originalUrl: url,
    };
  }

  // 4. Ok.ru (Odnoklassniki)
  const okMatch = url.match(/ok\.ru\/(?:video|videoembed)\/(\d+)/i);
  if (okMatch && okMatch[1]) {
    return {
      isValid: true,
      isDrive: false,
      isDirectVideo: false,
      driveId: null,
      embedUrl: `https://ok.ru/videoembed/${okMatch[1]}`,
      originalUrl: url,
    };
  }

  // 5. Video directo (.mp4, .webm, .ogg, .m3u8) u otro enlace embed
  const isDirectVideo = /\.(mp4|webm|ogg|m3u8)(\?.*)?$/i.test(url);

  return {
    isValid: true,
    isDrive: false,
    isDirectVideo,
    driveId: null,
    embedUrl: url,
    originalUrl: url,
  };
}

/**
 * Normalizes catalog rows across slight schema variations.
 */
export function normalizeCatalogItem(row) {
  return {
    ...row,
    id: row.id,
    titulo: row.titulo || row.title || 'Sin título',
    descripcion: row.descripcion || row.sinopsis || '',
    imagen_url: row.imagen_url || row.portada_url || row.poster_url || '',
    banner_url: row.banner_url || row.imagen_url || row.portada_url || '',
    tipo: row.tipo || 'Anime',
    genero: row.genero || row.generos || '',
    anio: row.anio ?? '',
    calificacion: Number(row.calificacion ?? row.puntuacion ?? row.rating ?? 0),
    en_portada: Boolean(row.en_portada),
  };
}

/**
 * Extracts numeric season order from strings like "Temporada 1", "2", "Season 10", "OVAs".
 */
export function getSeasonOrderValue(temporada) {
  const raw = String(temporada ?? '').trim();
  if (!raw) return 1;
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);
  const match = raw.match(/\d+/);
  if (match) return Number.parseInt(match[0], 10);
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Sorts chapters by temporada ascending (1, 2, 3...) and numero ascending.
 */
export function sortChapters(list = []) {
  return [...list].sort((a, b) => {
    const seasonStrA = String(a?.temporada || 'Temporada 1').trim();
    const seasonStrB = String(b?.temporada || 'Temporada 1').trim();

    const seasonNumA = getSeasonOrderValue(seasonStrA);
    const seasonNumB = getSeasonOrderValue(seasonStrB);
    if (seasonNumA !== seasonNumB) return seasonNumA - seasonNumB;

    const seasonCmp = seasonStrA.localeCompare(seasonStrB, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    if (seasonCmp !== 0) return seasonCmp;

    const numA = Number.isFinite(Number(a?.numero)) ? Number(a.numero) : Number.MAX_SAFE_INTEGER;
    const numB = Number.isFinite(Number(b?.numero)) ? Number(b.numero) : Number.MAX_SAFE_INTEGER;
    if (numA !== numB) return numA - numB;

    return String(a?.titulo || '').localeCompare(String(b?.titulo || ''), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripAccents(str) {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Formats a chapter title cleanly, stripping redundant anime names, season tags,
 * and repeated episode prefixes like "Ep. - One Punch Man T1 cap 1".
 */
export function formatChapterDisplayTitle(chapter, animeTitle = '', fallbackIndex = 1) {
  const parsedNum = Number.parseInt(chapter?.numero, 10);
  const epNum = Number.isFinite(parsedNum) && parsedNum > 0 ? parsedNum : fallbackIndex;
  const raw = String(chapter?.titulo || '').trim();

  if (!raw) return `Episodio ${epNum}`;

  let cleaned = raw;

  if (animeTitle) {
    const titleClean = String(animeTitle).trim();
    if (titleClean) {
      const escapedTitle = escapeRegExp(titleClean);
      cleaned = cleaned.replace(new RegExp(escapedTitle, 'gi'), ' ');
      const asciiTitle = stripAccents(titleClean);
      if (asciiTitle !== titleClean) {
        cleaned = cleaned.replace(new RegExp(escapeRegExp(asciiTitle), 'gi'), ' ');
      }
    }
  }

  cleaned = cleaned
    .replace(/(?:^|\s)(?:temporada|season|temp|t|s)\s*\.?\s*\d+\b/gi, ' ')
    .replace(/(?:^|\s)(?:episodio|episode|cap[ií]tulo|cap|ep|e)\s*\.?\s*\d*\b/gi, ' ')
    .replace(/\b\d+x\d+\b/gi, ' ')
    .replace(/^[\s\-–—:|·.,/]+|[\s\-–—:|·.,/]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (
    !cleaned ||
    /^\d+$/.test(cleaned) ||
    (animeTitle &&
      stripAccents(cleaned).toLowerCase() === stripAccents(String(animeTitle).trim()).toLowerCase())
  ) {
    return `Episodio ${epNum}`;
  }

  return `Ep. ${epNum} · ${cleaned}`;
}

const MAX_CACHED_ANIME_CHAPTER_KEYS = 15;

/**
 * Safely caches a title's chapter list in localStorage without overflowing mobile quota.
 */
export function safeCacheChapters(catalogoId, chapters) {
  if (!catalogoId || typeof localStorage === 'undefined') return;
  const targetKey = `kronoanime_caps_${catalogoId}`;
  try {
    const capKeys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith('kronoanime_caps_') && k !== targetKey) {
        capKeys.push(k);
      }
    }
    while (capKeys.length >= MAX_CACHED_ANIME_CHAPTER_KEYS) {
      const oldest = capKeys.shift();
      if (oldest) localStorage.removeItem(oldest);
    }
    localStorage.setItem(targetKey, JSON.stringify(chapters || []));
  } catch {
    try {
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith('kronoanime_caps_')) {
          localStorage.removeItem(k);
        }
      }
      localStorage.setItem(targetKey, JSON.stringify((chapters || []).slice(0, 50)));
    } catch {
      // Ignore storage quota errors
    }
  }
}
