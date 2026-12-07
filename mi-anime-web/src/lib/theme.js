export const ACCENT_THEMES = {
  rose: {
    id: 'rose',
    name: 'Rojo Netflix',
    primary: '#E50914',
    hover: '#F40612',
    soft: 'rgba(229, 9, 20, 0.18)',
    text: '#f87171',
    vipOnly: false,
  },
  blue: {
    id: 'blue',
    name: 'Azul Neón',
    primary: '#0ea5e9',
    hover: '#38bdf8',
    soft: 'rgba(14, 165, 233, 0.18)',
    text: '#38bdf8',
    vipOnly: false,
  },
  purple: {
    id: 'purple',
    name: 'Morado Otaku',
    primary: '#9333ea',
    hover: '#a855f7',
    soft: 'rgba(147, 51, 234, 0.18)',
    text: '#c084fc',
    vipOnly: false,
  },
  emerald: {
    id: 'emerald',
    name: 'Verde Esmeralda',
    primary: '#059669',
    hover: '#10b981',
    soft: 'rgba(5, 150, 105, 0.18)',
    text: '#34d399',
    vipOnly: false,
  },
  gold: {
    id: 'gold',
    name: 'Dorado',
    primary: '#d97706',
    hover: '#f59e0b',
    soft: 'rgba(217, 119, 6, 0.2)',
    text: '#fbbf24',
    vipOnly: false,
  },
};

export const BG_THEMES = {
  oled: { id: 'oled', name: 'Negro Puro', bg: '#000000', card: '#141414' },
  slate: { id: 'slate', name: 'Gris Noche', bg: '#111318', card: '#1B1E26' },
  midnight: { id: 'midnight', name: 'Medianoche', bg: '#090D16', card: '#131A2A' },
};

export const DEFAULT_PREFS = {
  accent: 'rose',
  bg: 'oled',
  compactGrid: false,
  sharpCorners: false,
  dataSaver: false,
  autoNextEpisode: true,
  skipIntroButton: true,
  preferredAudio: 'todos',
};

const STORAGE_KEY = 'kronoanime_ui_prefs_v1';

export function loadThemePrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveAndApplyTheme(prefs) {
  const merged = { ...DEFAULT_PREFS, ...prefs };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {}

  const accent = ACCENT_THEMES[merged.accent] || ACCENT_THEMES.rose;
  const bg = BG_THEMES[merged.bg] || BG_THEMES.oled;
  const root = document.documentElement;

  root.style.setProperty('--ka-accent', accent.primary);
  root.style.setProperty('--ka-accent-hover', accent.hover);
  root.style.setProperty('--ka-accent-soft', accent.soft);
  root.style.setProperty('--ka-accent-text', accent.text);
  root.style.setProperty('--ka-bg', bg.bg);
  root.style.setProperty('--ka-card', bg.card);
  root.dataset.compactGrid = merged.compactGrid ? 'true' : 'false';
  root.dataset.sharpCorners = merged.sharpCorners ? 'true' : 'false';
  root.dataset.dataSaver = merged.dataSaver ? 'true' : 'false';

  return merged;
}
