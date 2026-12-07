export const ANIME_AVATARS = [
  { id: 'katana', label: 'Espadachín', emoji: '⚔️', gradient: 'from-rose-600 to-orange-500' },
  { id: 'kitsune', label: 'Kitsune', emoji: '🦊', gradient: 'from-amber-500 to-red-600' },
  { id: 'shinobi', label: 'Shinobi', emoji: '🥷', gradient: 'from-zinc-700 to-slate-900' },
  { id: 'mecha', label: 'Mecha', emoji: '🤖', gradient: 'from-blue-600 to-cyan-500' },
  { id: 'dragon', label: 'Dragón', emoji: '🐉', gradient: 'from-emerald-600 to-teal-500' },
  { id: 'sakura', label: 'Sakura', emoji: '🌸', gradient: 'from-pink-500 to-rose-400' },
  { id: 'crown', label: 'Monarca', emoji: '👑', gradient: 'from-amber-400 to-yellow-600' },
  { id: 'thunder', label: 'Relámpago', emoji: '⚡', gradient: 'from-purple-600 to-indigo-500' },
];

const PROFILE_PREFS_KEY = 'kronoanime_profile_prefs_v1';

export function loadProfilePrefs() {
  try {
    const raw = localStorage.getItem(PROFILE_PREFS_KEY);
    return raw
      ? { nickname: '', avatarId: 'katana', avatarUrl: '', ...JSON.parse(raw) }
      : { nickname: '', avatarId: 'katana', avatarUrl: '' };
  } catch {
    return { nickname: '', avatarId: 'katana', avatarUrl: '' };
  }
}

export function saveProfilePrefs(prefs) {
  const rawUrl = String(prefs.avatarUrl || '').trim();
  let safeUrl = '';
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        safeUrl = rawUrl;
      }
    } catch {}
  }

  const next = {
    nickname: (prefs.nickname || '').trim().slice(0, 24),
    avatarId: prefs.avatarId || 'katana',
    avatarUrl: safeUrl,
  };
  try {
    localStorage.setItem(PROFILE_PREFS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function computeWatchedHours(watchedChapters = {}, chapterProgress = {}) {
  const watchedCount = Object.keys(watchedChapters || {}).length;
  let partialSeconds = 0;
  for (const val of Object.values(chapterProgress || {})) {
    partialSeconds += Number(val?.time) || 0;
  }
  const totalMinutes = watchedCount * 24 + Math.floor(partialSeconds / 60);
  return Math.round((totalMinutes / 60) * 10) / 10;
}

export function getUserDynamicBadges(watchedHours = 0, isAdmin = false) {
  const badges = [];
  if (isAdmin) {
    badges.push({
      id: 'admin',
      label: 'Admin KronoAnime',
      emoji: '🛡️',
      className: 'bg-rose-500/20 border-rose-400/50 text-rose-300',
    });
  }
  if (watchedHours >= 30) {
    badges.push({
      id: 'legend',
      label: 'Leyenda Otaku',
      emoji: '🐉',
      className: 'bg-rose-500/20 border-rose-500/40 text-rose-300',
    });
  } else if (watchedHours >= 10) {
    badges.push({
      id: 'marathon',
      label: 'Maratonista',
      emoji: '🔥',
      className: 'bg-orange-500/20 border-orange-500/40 text-orange-300',
    });
  } else if (watchedHours >= 2) {
    badges.push({
      id: 'hunter',
      label: 'Explorador',
      emoji: '⚔️',
      className: 'bg-sky-500/20 border-sky-500/40 text-sky-300',
    });
  } else {
    badges.push({
      id: 'rookie',
      label: 'Iniciado',
      emoji: '🌸',
      className: 'bg-white/5 border-white/15 text-zinc-300',
    });
  }
  return badges;
}
