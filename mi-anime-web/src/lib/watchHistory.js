const HISTORY_KEY = 'kronoanime_watch_history_v1';
let memoryHistoryCache = null;

function cloneHistoryData(data) {
  return {
    watchedChapters: { ...(data?.watchedChapters || {}) },
    chapterProgress: { ...(data?.chapterProgress || {}) },
    continueWatching: Array.isArray(data?.continueWatching) ? [...data.continueWatching] : [],
  };
}

function persistHistory(data) {
  memoryHistoryCache = data;
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(data));
  } catch {}
  return cloneHistoryData(data);
}

export function loadWatchHistory() {
  if (memoryHistoryCache) {
    return cloneHistoryData(memoryHistoryCache);
  }
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw
      ? JSON.parse(raw)
      : { watchedChapters: {}, chapterProgress: {}, continueWatching: [] };
    memoryHistoryCache = {
      watchedChapters: parsed?.watchedChapters || {},
      chapterProgress: parsed?.chapterProgress || {},
      continueWatching: Array.isArray(parsed?.continueWatching) ? parsed.continueWatching : [],
    };
    return cloneHistoryData(memoryHistoryCache);
  } catch {
    return { watchedChapters: {}, chapterProgress: {}, continueWatching: [] };
  }
}

export function markChapterWatched(anime, chapter) {
  if (!anime?.id || !chapter?.id) return loadWatchHistory();
  const data = loadWatchHistory();

  data.watchedChapters = data.watchedChapters || {};
  data.chapterProgress = data.chapterProgress || {};
  data.watchedChapters[String(chapter.id)] = true;

  const entry = {
    animeId: anime.id,
    title: anime.titulo || anime.title || 'Anime',
    poster: anime.portada_url || anime.banner_url || anime.imagen_url || '',
    chapterId: chapter.id,
    chapterNumber: chapter.numero || chapter.episodio || chapter.capitulo || 1,
    chapterTitle: chapter.titulo || `Episodio ${chapter.numero || 1}`,
    updatedAt: Date.now(),
  };

  data.continueWatching = [
    entry,
    ...(data.continueWatching || []).filter((item) => String(item.animeId) !== String(anime.id)),
  ].slice(0, 12);

  return persistHistory(data);
}

export function saveChapterProgress(chapterId, currentTime, duration) {
  const data = loadWatchHistory();
  if (!chapterId || !Number.isFinite(currentTime)) return data;
  data.chapterProgress = data.chapterProgress || {};
  data.watchedChapters = data.watchedChapters || {};

  const safeTime = Math.max(0, Math.floor(currentTime));
  const safeDur = Math.max(0, Math.floor(duration || 0));
  const percentage =
    safeDur > 0 ? Math.min(100, Math.max(0, Math.round((safeTime / safeDur) * 100))) : 0;

  // Si faltan menos de 15 segundos para terminar el episodio, marcar como visto y limpiar tiempo
  if (safeDur > 0 && safeDur - safeTime < 15) {
    delete data.chapterProgress[String(chapterId)];
    data.watchedChapters[String(chapterId)] = true;
  } else if (safeTime >= 1) {
    data.chapterProgress[String(chapterId)] = {
      time: safeTime,
      duration: safeDur,
      percentage,
      updatedAt: Date.now(),
    };
  }

  return persistHistory(data);
}

export function buildCompactProgressMap(chapterProgress = {}) {
  const entries = Object.entries(chapterProgress || {})
    .filter(([, val]) => val && Number(val.time) >= 1)
    .sort((a, b) => Number(b[1]?.updatedAt || 0) - Number(a[1]?.updatedAt || 0))
    .slice(0, 40);

  const compact = {};
  for (const [id, val] of entries) {
    const t = Math.floor(Number(val.time) || 0);
    const d = Math.floor(Number(val.duration) || 0);
    const p =
      val.percentage !== undefined
        ? Math.min(100, Math.max(0, Math.round(Number(val.percentage) || 0)))
        : d > 0
        ? Math.min(100, Math.max(0, Math.round((t / d) * 100)))
        : 0;
    compact[id] = {
      t,
      d,
      p,
      u: Number(val.updatedAt) || Date.now(),
    };
  }
  return compact;
}

export function mergeRemoteChapterProgress(remoteCompact) {
  const data = loadWatchHistory();
  if (!remoteCompact || typeof remoteCompact !== 'object') return data;
  data.chapterProgress = data.chapterProgress || {};

  let changed = false;
  for (const [id, val] of Object.entries(remoteCompact)) {
    if (!val || typeof val !== 'object') continue;
    const remoteTime = Math.floor(Number(val.t ?? val.time) || 0);
    const remoteDur = Math.floor(Number(val.d ?? val.duration) || 0);
    const remotePct =
      val.p !== undefined || val.percentage !== undefined
        ? Math.min(100, Math.max(0, Math.round(Number(val.p ?? val.percentage) || 0)))
        : remoteDur > 0
        ? Math.min(100, Math.max(0, Math.round((remoteTime / remoteDur) * 100)))
        : 0;
    const remoteUpdated = Number(val.u ?? val.updatedAt) || 0;
    if (remoteTime < 1) continue;

    const local = data.chapterProgress[id];
    const localUpdated = Number(local?.updatedAt) || 0;
    if (!local || remoteUpdated > localUpdated) {
      data.chapterProgress[id] = {
        time: remoteTime,
        duration: remoteDur,
        percentage: remotePct,
        updatedAt: remoteUpdated || Date.now(),
      };
      changed = true;
    }
  }

  if (changed) {
    return persistHistory(data);
  }
  return data;
}

export function getChapterSavedTime(chapterId) {
  if (!chapterId) return 0;
  const data = loadWatchHistory();
  return Number(data.chapterProgress?.[String(chapterId)]?.time) || 0;
}

export function isChapterWatched(chapterId) {
  const data = loadWatchHistory();
  return Boolean(data.watchedChapters?.[String(chapterId)]);
}

export function removeFromContinueWatching(animeId) {
  const data = loadWatchHistory();
  data.continueWatching = (data.continueWatching || []).filter(
    (item) => String(item.animeId) !== String(animeId)
  );
  return persistHistory(data);
}

export function clearWatchHistory() {
  return persistHistory({
    watchedChapters: {},
    chapterProgress: {},
    continueWatching: [],
  });
}
