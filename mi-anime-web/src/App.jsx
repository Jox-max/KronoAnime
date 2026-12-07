import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bookmark, Heart, Search, Shield, X } from 'lucide-react';
import BottomNav from './components/BottomNav';
import ErrorBoundary from './components/ErrorBoundary';
import HomeView from './components/HomeView';
import NetflixIntroSplash from './components/NetflixIntroSplash';
import TitleCard from './components/TitleCard';
import { removeSocialBarScript } from './lib/adManager';
import { initAdMobAndPreload, isNativeAndroid, showRewardedAdForPlayback } from './lib/admobService';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { DEMO_CATALOG, DEMO_CHAPTERS } from './lib/demoCatalog';
import { loadThemePrefs, saveAndApplyTheme } from './lib/theme';
import { saveProfilePrefs } from './lib/userProfilePrefs';
import {
  buildCompactProgressMap,
  clearWatchHistory,
  loadWatchHistory,
  markChapterWatched,
  mergeRemoteChapterProgress,
  removeFromContinueWatching,
  saveChapterProgress,
} from './lib/watchHistory';
import { fetchUserRole, supabase } from './lib/supabase';
import { normalizeCatalogItem, safeCacheChapters, sortChapters } from './lib/videoUtils';

const AdminPanel = lazy(() => import('./components/AdminPanel'));
const AuthScreen = lazy(() => import('./components/AuthScreen'));
const MoreView = lazy(() => import('./components/MoreView'));
const SettingsView = lazy(() => import('./components/SettingsView'));
const TitleDetailModal = lazy(() => import('./components/TitleDetailModal'));
const VideoPlayerModal = lazy(() => import('./components/VideoPlayerModal'));
const SupportInboxModal = lazy(() => import('./components/SupportInboxModal'));
const SupportJoxModal = lazy(() =>
  import('./components/VipAndAdModal').then((m) => ({ default: m.SupportJoxModal }))
);

const CATALOG_BATCH_SIZE = 10;

function loadCachedCatalog() {
  try {
    const cachedRaw = localStorage.getItem('kronoanime_cached_catalog_v1');
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizeCatalogItem);
      }
    }
  } catch {}
  return [];
}

function loadCachedChapters(catalogoId) {
  if (!catalogoId) return null;
  try {
    const raw = localStorage.getItem(`kronoanime_caps_${catalogoId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortChapters(parsed) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [introState, setIntroState] = useState('visible'); // 'visible' | 'fading' | 'done'
  const [user, setUser] = useState(null);
  const [userRole, setUserRole] = useState('invitado');
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== "undefined" ? !navigator.onLine : false);
  const [offlineVideoAlert, setOfflineVideoAlert] = useState(false);
  const [adRewardAlert, setAdRewardAlert] = useState(null);
  const [updateAvailable, setUpdateAvailable] = useState(null);
  const [liveAppConfig, setLiveAppConfig] = useState(null);
  const [watchHistoryState, setWatchHistoryState] = useState(() => loadWatchHistory());
  const [isGuest, setIsGuest] = useState(false);

  const [activeTab, setActiveTab] = useState('inicio');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('Todos');
  const [genreFilter, setGenreFilter] = useState('Todos');
  const [sortBy, setSortBy] = useState('recientes');

  const [initialCachedCatalog] = useState(() => loadCachedCatalog());
  const [catalog, setCatalog] = useState(initialCachedCatalog);
  const [loadingCatalog, setLoadingCatalog] = useState(() => initialCachedCatalog.length === 0);
  const [visibleCatalogLimit, setVisibleCatalogLimit] = useState(CATALOG_BATCH_SIZE);
  const [supabaseError, setSupabaseError] = useState('');
  const [isDataSaver, setIsDataSaver] = useState(
    () => typeof document !== 'undefined' && document.documentElement?.dataset?.dataSaver === 'true'
  );

  const [selectedTitle, setSelectedTitle] = useState(null);
  const [titleChapters, setTitleChapters] = useState([]);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [playingChapter, setPlayingChapter] = useState(null);
  const [isPlayerMinimized, setIsPlayerMinimized] = useState(false);

  const selectedTitleRef = useRef(null);
  const playingChapterRef = useRef(null);
  const watchHistoryRef = useRef(watchHistoryState);
  const chaptersCacheRef = useRef(new Map());
  const catalogSupportsOrderRef = useRef(true);
  const capitulosOrderModeRef = useRef('full');
  const hasCachedCatalogRef = useRef(initialCachedCatalog.length > 0);
  const homeScrollYRef = useRef(0);

  useEffect(() => {
    selectedTitleRef.current = selectedTitle;
  }, [selectedTitle]);

  useEffect(() => {
    playingChapterRef.current = playingChapter;
  }, [playingChapter]);

  useEffect(() => {
    watchHistoryRef.current = watchHistoryState;
  }, [watchHistoryState]);

  const [showSupportJoxModal, setShowSupportJoxModal] = useState(false);
  const [exitToastVisible, setExitToastVisible] = useState(false);
  const [supportModal, setSupportModal] = useState({
    open: false,
    category: '',
    title: '',
    episode: '',
  });

  const playerControlRef = useRef(null);
  const skipNextPopRef = useRef(0);
  const exitArmedRef = useRef(false);
  const exitTimerRef = useRef(null);
  const historyArmedRef = useRef(false);
  const navSnapshotRef = useRef({
    playingChapter: null,
    showSupportJoxModal: false,
    selectedTitle: null,
    activeTab: 'inicio',
    searchOpen: false,
  });

  const pushHistoryState = useCallback((stateObj) => {
    if (typeof window === 'undefined' || !window.history?.pushState) return;
    try {
      window.history.pushState(stateObj, '');
    } catch {}
  }, []);

  const watchlistKey = `kronoanime_milista_${user?.id || 'guest'}`;
  const [watchlistIds, setWatchlistIds] = useState([]);

  useEffect(() => {
    try {
      const readList = (key) => {
        const raw = localStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
      };

      const merged = new Set([
        ...readList(watchlistKey),
        ...readList(`animenexo_pendientes_${user?.id || 'guest'}`),
        ...(user?.id ? readList('kronoanime_milista_guest') : []),
        ...(user?.id ? readList('animenexo_pendientes_guest') : []),
        ...(Array.isArray(user?.user_metadata?.mi_lista)
          ? user.user_metadata.mi_lista.map(String).filter(Boolean)
          : []),
      ]);

      const nextList = Array.from(merged);
      setWatchlistIds(nextList);
      localStorage.setItem(watchlistKey, JSON.stringify(nextList));
    } catch {
      setWatchlistIds([]);
    }
  }, [watchlistKey, user?.id]);

  const watchlistSet = useMemo(
    () => new Set(watchlistIds.map(String)),
    [watchlistIds]
  );

  const toggleWatchlist = useCallback(
    (id) => {
      if (id == null) return;
      const strId = String(id);
      setWatchlistIds((prev) => {
        const normalizedPrev = prev.map(String);
        const exists = normalizedPrev.includes(strId);
        const next = exists
          ? normalizedPrev.filter((item) => item !== strId)
          : [...normalizedPrev, strId];
        try {
          localStorage.setItem(watchlistKey, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        if (user?.id && typeof navigator !== 'undefined' && navigator.onLine) {
          supabase.auth.updateUser({ data: { mi_lista: next } }).catch(() => {});
        }
        return next;
      });
    },
    [watchlistKey, user?.id]
  );

  const authSyncSeqRef = useRef(0);
  const currentUserIdRef = useRef(null);

  const syncUserSession = useCallback(async (sessionUser) => {
    const seq = ++authSyncSeqRef.current;
    const nextUserId = sessionUser?.id || null;
    const switchedAccount = currentUserIdRef.current !== nextUserId;
    currentUserIdRef.current = nextUserId;

    setUser(sessionUser || null);

    if (sessionUser) {
      setIsGuest(false);
      if (switchedAccount) {
        setUserRole('usuario');
      }

      // Desbloquear UI de inmediato y verificar rol en segundo plano (permitiendo múltiples dispositivos)
      if (seq === authSyncSeqRef.current) {
        setAuthReady(true);
      }

      try {
        const safeRol = await Promise.race([
          fetchUserRole(sessionUser.id),
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 2500)),
        ]);
        if (seq !== authSyncSeqRef.current) return;
        setUserRole(safeRol);
      } catch {
        if (seq !== authSyncSeqRef.current) return;
        // Fail-closed: nunca conservar privilegios previos si falla o tarda la verificación de rol
        setUserRole('usuario');
      }
    } else {
      setUserRole('invitado');
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsGuest(true);
      }
    }
    if (seq === authSyncSeqRef.current) {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const goOnline = () => setIsOffline(false);
    const goOffline = () => {
      setIsOffline(true);
      setIsGuest((prev) => prev || true);
      setAuthReady(true);
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);

    let mounted = true;
    const safetyTimer = setTimeout(() => {
      if (mounted) {
        setIsGuest((prev) => prev || true);
        setAuthReady(true);
      }
    }, 1200);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        clearTimeout(safetyTimer);
        if (mounted) syncUserSession(data?.session?.user || null);
      })
      .catch(() => {
        clearTimeout(safetyTimer);
        if (mounted) {
          setIsGuest(true);
          setAuthReady(true);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      clearTimeout(safetyTimer);
      if (event === 'INITIAL_SESSION') return;
      if (event === 'USER_UPDATED' && session?.user?.id === currentUserIdRef.current) {
        return;
      }
      syncUserSession(session?.user || null, { isFreshSignIn: event === 'SIGNED_IN' });
    });

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      subscription.unsubscribe();
    };
  }, [syncUserSession]);

  const handleCatalogChange = useCallback((nextList) => {
    const normalized = Array.isArray(nextList) ? nextList.map(normalizeCatalogItem) : [];
    setCatalog(normalized);
    try {
      localStorage.setItem("kronoanime_cached_catalog_v1", JSON.stringify(normalized));
    } catch {}
    setSelectedTitle((prev) => {
      if (!prev) return null;
      return normalized.find((item) => String(item.id) === String(prev.id)) || null;
    });
  }, []);

  const catalogFetchedRef = useRef(false);

  const loadCatalog = useCallback(async ({ silent = false, force = false } = {}) => {
    if (!force && catalogFetchedRef.current) {
      return;
    }

    const hasCached = hasCachedCatalogRef.current;
    if (!silent && !hasCached) {
      setLoadingCatalog(true);
    }
    setSupabaseError('');

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setLoadingCatalog(false);
      return;
    }

    try {
      let result = catalogSupportsOrderRef.current
        ? await supabase
            .from('catalogo')
            .select('*')
            .order('created_at', { ascending: false })
        : await supabase.from('catalogo').select('*');

      if (result.error && result.error.code === '42703') {
        catalogSupportsOrderRef.current = false;
        result = await supabase.from('catalogo').select('*');
      }

      if (result.error) throw result.error;

      const list = (result.data || []).map(normalizeCatalogItem);
      catalogFetchedRef.current = true;
      hasCachedCatalogRef.current = list.length > 0;
      setCatalog(list);
      setSelectedTitle((prev) => {
        if (!prev) return null;
        return list.find((item) => String(item.id) === String(prev.id)) || null;
      });
      try {
        localStorage.setItem("kronoanime_cached_catalog_v1", JSON.stringify(list));
      } catch {}
    } catch {
      if (!silent && !hasCached) {
        setCatalog(DEMO_CATALOG.map(normalizeCatalogItem));
      }
    }

    setLoadingCatalog(false);
  }, []);

  const handleRefreshCatalog = useCallback(
    (opts) => loadCatalog({ ...(opts || {}), force: true }),
    [loadCatalog]
  );

  const userId = user?.id || null;

  useEffect(() => {
    if ((userId || isGuest) && !catalogFetchedRef.current) {
      loadCatalog({ silent: hasCachedCatalogRef.current });
    }
  }, [userId, isGuest, loadCatalog]);

  const isAdmin = Boolean(user && userRole === 'admin');

  useEffect(() => {
    // No cargar anuncios globales en Inicio ni fuera del reproductor
    removeSocialBarScript();
  }, []);

  useEffect(() => {
    if ((activeTab === 'admin' && !isAdmin) || activeTab === 'comunidad') {
      setActiveTab('inicio');
    }
  }, [activeTab, isAdmin]);

  useEffect(() => {
    initAdMobAndPreload();
    if (isNativeAndroid()) {
      StatusBar.setBackgroundColor({ color: '#000000' }).catch(() => {});
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    }
    // Comprobar si hay una nueva versión semántica en GitHub Releases (ej. v2.1.0)
    fetch('https://api.github.com/repos/Jox-max/KronoAnime/releases/latest')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const tag = String(data?.tag_name || '').replace(/^v/i, '').trim();
        if (tag && /^\d+\.\d+/.test(tag) && tag !== '2.0.0') {
          setUpdateAvailable({
            version: tag,
            url: 'https://github.com/Jox-max/KronoAnime/releases/latest/download/app-debug.apk',
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    let handle;
    CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (playingChapterRef.current) {
        setPlayingChapter(null);
        return;
      }
      if (selectedTitleRef.current) {
        setSelectedTitle(null);
        return;
      }
      if (searchOpen) {
        setSearchOpen(false);
        setSearchQuery('');
        return;
      }
      if (activeTab !== 'inicio') {
        setActiveTab('inicio');
        return;
      }
      if (canGoBack) {
        window.history.back();
      } else {
        CapacitorApp.exitApp();
      }
    }).then((h) => {
      handle = h;
    });
    return () => {
      handle?.remove?.();
    };
  }, [activeTab, searchOpen]);

  const handleRequestPlayChapter = useCallback(async (chapter) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOfflineVideoAlert(true);
      return;
    }

    if (!isAdmin) {
      const adResult = await showRewardedAdForPlayback();
      if (!adResult.unlocked) {
        setAdRewardAlert(
          adResult.message || 'Debes ver el anuncio completo para desbloquear el video.'
        );
        return;
      }
    }

    if (!playingChapterRef.current) {
      pushHistoryState({ modal: 'player', id: chapter?.id || null });
    }
    setPlayingChapter(chapter);
    setIsPlayerMinimized(false);
  }, [isAdmin, pushHistoryState]);

  const handleOpenTitle = useCallback(async (item, { autoPlayChapterId = null, autoPlayFirst = false } = {}) => {
    if (!item) return;
    if (!selectedTitleRef.current) {
      pushHistoryState({ modal: 'detail', id: item?.id || null });
    }
    setSelectedTitle(item);

    const itemIdStr = String(item.id);
    if (itemIdStr.startsWith('demo-')) {
      const demoCaps = DEMO_CHAPTERS[item.id] || [];
      setTitleChapters(demoCaps);
      setLoadingChapters(false);

      if (autoPlayChapterId && demoCaps.length > 0) {
        const targetCap = demoCaps.find((c) => String(c.id) === String(autoPlayChapterId));
        if (targetCap) handleRequestPlayChapter(targetCap);
      } else if (autoPlayFirst && demoCaps.length > 0) {
        const cont = watchHistoryRef.current.continueWatching?.find(
          (e) => String(e.animeId) === itemIdStr
        );
        const savedCap = cont
          ? demoCaps.find((c) => String(c.id) === String(cont.chapterId))
          : null;
        handleRequestPlayChapter(savedCap || demoCaps[0]);
      }
      return;
    }

    // Mostrar caché en memoria o localStorage de inmediato (stale-while-revalidate)
    const memCached = chaptersCacheRef.current.get(itemIdStr);
    const localCached = memCached || loadCachedChapters(item.id);
    if (localCached && localCached.length > 0) {
      chaptersCacheRef.current.set(itemIdStr, localCached);
      setTitleChapters(localCached);
      setLoadingChapters(false);
    } else {
      setTitleChapters([]);
      setLoadingChapters(true);
    }

    let loadedCaps = localCached || [];
    if (typeof navigator === 'undefined' || navigator.onLine) {
      const fetchChaptersByMode = async (mode) => {
        if (mode === 'full') {
          return supabase
            .from('capitulos')
            .select('*')
            .eq('catalogo_id', item.id)
            .order('temporada', { ascending: true })
            .order('numero', { ascending: true });
        }
        if (mode === 'numero') {
          return supabase
            .from('capitulos')
            .select('*')
            .eq('catalogo_id', item.id)
            .order('numero', { ascending: true });
        }
        return supabase.from('capitulos').select('*').eq('catalogo_id', item.id);
      };

      let result = await fetchChaptersByMode(capitulosOrderModeRef.current);
      if (result.error && result.error.code === '42703' && capitulosOrderModeRef.current === 'full') {
        capitulosOrderModeRef.current = 'numero';
        result = await fetchChaptersByMode('numero');
      }
      if (result.error && result.error.code === '42703' && capitulosOrderModeRef.current === 'numero') {
        capitulosOrderModeRef.current = 'none';
        result = await fetchChaptersByMode('none');
      }

      if (!result.error) {
        loadedCaps = sortChapters(result.data || []);
        chaptersCacheRef.current.set(itemIdStr, loadedCaps);
        safeCacheChapters(item.id, loadedCaps);
        if (String(selectedTitleRef.current?.id || item.id) === itemIdStr) {
          setTitleChapters(loadedCaps);
        }
      }
    }

    setLoadingChapters(false);

    if (autoPlayChapterId && loadedCaps.length > 0) {
      const targetCap = loadedCaps.find((c) => String(c.id) === String(autoPlayChapterId));
      if (targetCap) {
        handleRequestPlayChapter(targetCap);
      }
    } else if (autoPlayFirst && loadedCaps.length > 0) {
      const cont = watchHistoryRef.current.continueWatching?.find(
        (e) => String(e.animeId) === itemIdStr
      );
      const savedCap = cont
        ? loadedCaps.find((c) => String(c.id) === String(cont.chapterId))
        : null;
      handleRequestPlayChapter(savedCap || loadedCaps[0]);
    }
  }, [pushHistoryState, handleRequestPlayChapter]);

  const handlePlayFeatured = useCallback(
    (it) => handleOpenTitle(it, { autoPlayFirst: true }),
    [handleOpenTitle]
  );

  const handleCloseDetailModal = useCallback(() => {
    setSelectedTitle(null);
    if (typeof window !== 'undefined' && window.history?.state?.modal === 'detail') {
      skipNextPopRef.current += 1;
      try {
        window.history.back();
      } catch {
        skipNextPopRef.current = Math.max(0, skipNextPopRef.current - 1);
      }
    }
  }, []);

  const handleClosePlayerModal = useCallback(() => {
    playerControlRef.current?.pauseAndSaveProgress?.();
    setPlayingChapter(null);
    setIsPlayerMinimized(false);
    if (typeof window !== 'undefined' && window.history?.state?.modal === 'player') {
      skipNextPopRef.current += 1;
      try {
        window.history.back();
      } catch {
        skipNextPopRef.current = Math.max(0, skipNextPopRef.current - 1);
      }
    }
  }, []);


  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`perfil-sync-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'perfiles', filter: `id=eq.${user.id}` },
        (payload) => {
          const p = payload.new;
          if (!p) return;
          const nextRol = p.rol
            ? (String(p.rol).trim().toLowerCase() === 'admin' ? 'admin' : 'usuario')
            : userRole;
          if (p.rol && nextRol !== userRole) {
            setUserRole(nextRol);
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [user?.id, userRole]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    setUser(null);
    setUserRole('invitado');
    setIsGuest(false);
    setSelectedTitle(null);
    setPlayingChapter(null);
    setSearchOpen(false);
    setSearchQuery('');
    historyArmedRef.current = false;
    exitArmedRef.current = false;
    setExitToastVisible(false);
    setActiveTab('inicio');
  }

  useEffect(() => {
    navSnapshotRef.current = {
      isPlayerMinimized,
      playingChapter,
      showSupportJoxModal,
      selectedTitle,
      activeTab,
      searchOpen,
    };
  }, [playingChapter, showSupportJoxModal, selectedTitle, activeTab, searchOpen]);

  useEffect(() => {
    if (!authReady || (!user && !isGuest)) return undefined;

    const ensureBaseGuard = () => {
      if (typeof window === 'undefined' || !window.history?.pushState) return;
      const st = window.history.state;
      if (!st || (!st.kaGuard && !st.modal)) {
        try {
          if (!st?.kaApp) {
            window.history.replaceState({ kaApp: true }, '');
          }
          window.history.pushState({ kaGuard: true }, '');
          historyArmedRef.current = true;
        } catch {}
      }
    };

    if (!historyArmedRef.current) {
      ensureBaseGuard();
    }

    // En Android WebView / Chrome, asegurar un pushState tras el primer gesto de usuario
    const handleFirstUserGesture = () => {
      ensureBaseGuard();
    };
    window.addEventListener('pointerdown', handleFirstUserGesture, { once: true, capture: true });

    const handlePopState = () => {
      if (skipNextPopRef.current > 0) {
        skipNextPopRef.current -= 1;
        return;
      }

      const snap = navSnapshotRef.current;

      if (snap.playingChapter && !snap.isPlayerMinimized) {
        // Mientras la pantalla del reproductor esté bloqueada con el candado, no funciona el gesto atrás
        if (playerControlRef.current?.isLocked?.()) {
          pushHistoryState({ modal: 'player', id: snap.playingChapter?.id || null });
          playerControlRef.current?.notifyLocked?.();
          return;
        }
        // Minimizar al mini-reproductor flotante en lugar de cerrar
        setIsPlayerMinimized(true);
        ensureBaseGuard();
        return;
      }

      if (snap.showSupportJoxModal) {
        setShowSupportJoxModal(false);
        ensureBaseGuard();
        return;
      }

      if (snap.selectedTitle) {
        setSelectedTitle(null);
        ensureBaseGuard();
        return;
      }

      if (snap.activeTab !== 'inicio' || snap.searchOpen) {
        setActiveTab('inicio');
        setSearchOpen(false);
        setSearchQuery('');
        ensureBaseGuard();
        return;
      }

      if (exitArmedRef.current) {
        if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
        exitArmedRef.current = false;
        setExitToastVisible(false);
        historyArmedRef.current = false;
        return;
      }

      exitArmedRef.current = true;
      setExitToastVisible(true);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      exitTimerRef.current = setTimeout(() => {
        exitArmedRef.current = false;
        setExitToastVisible(false);
      }, 2200);

      pushHistoryState({ kaGuard: true });
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('pointerdown', handleFirstUserGesture, { capture: true });
      window.removeEventListener('popstate', handlePopState);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, [authReady, user, isGuest, pushHistoryState]);

  useEffect(() => {
    if (user?.user_metadata?.progreso_episodios) {
      setWatchHistoryState(
        mergeRemoteChapterProgress(user.user_metadata.progreso_episodios)
      );
    }
    if (user?.user_metadata?.ui_prefs) {
      const applied = saveAndApplyTheme({ ...user.user_metadata.ui_prefs });
      setIsDataSaver(Boolean(applied?.dataSaver));
      setPlayerPrefs({
        autoNextEpisode: applied?.autoNextEpisode !== false,
        skipIntroButton: applied?.skipIntroButton !== false,
      });
    }
    if (user?.user_metadata?.profile_prefs) {
      saveProfilePrefs(user.user_metadata.profile_prefs);
    }
  }, [user?.id]);

  const [playerPrefs, setPlayerPrefs] = useState(() => {
    const initial = loadThemePrefs();
    return {
      autoNextEpisode: initial.autoNextEpisode !== false,
      skipIntroButton: initial.skipIntroButton !== false,
    };
  });

  const handleSyncThemePrefs = useCallback(
    (nextPrefs) => {
      setIsDataSaver(Boolean(nextPrefs?.dataSaver));
      setPlayerPrefs({
        autoNextEpisode: nextPrefs?.autoNextEpisode !== false,
        skipIntroButton: nextPrefs?.skipIntroButton !== false,
      });
      if (user?.id && typeof navigator !== 'undefined' && navigator.onLine) {
        supabase.auth.updateUser({ data: { ui_prefs: nextPrefs } }).catch(() => {});
      }
    },
    [user?.id]
  );

  const handleClearWatchHistory = useCallback(() => {
    setWatchHistoryState(clearWatchHistory());
  }, []);

  const handleSyncProfilePrefs = useCallback(
    (nextProfilePrefs) => {
      if (user?.id && typeof navigator !== 'undefined' && navigator.onLine) {
        supabase.auth.updateUser({ data: { profile_prefs: nextProfilePrefs } }).catch(() => {});
      }
    },
    [user?.id]
  );

  const handleSaveChapterProgress = useCallback(
    (chapterId, time, dur, { syncRemote = false } = {}) => {
      const nextHistory = saveChapterProgress(chapterId, time, dur);
      setWatchHistoryState(nextHistory);
      if (syncRemote && user?.id && typeof navigator !== 'undefined' && navigator.onLine) {
        const compactMap = buildCompactProgressMap(nextHistory?.chapterProgress);
        supabase.auth
          .updateUser({ data: { progreso_episodios: compactMap } })
          .catch(() => {});
      }
    },
    [user?.id]
  );

  const handleAppConfigChange = useCallback((cfg) => {
    setLiveAppConfig(
      cfg
        ? {
            id: cfg.id,
            banner_activo: Boolean(cfg.banner_activo),
            banner_texto: cfg.banner_texto || '',
            modo_mantenimiento: Boolean(cfg.modo_mantenimiento),
            ad_banner_script: cfg.ad_banner_script || '',
            ad_interstitial_script: cfg.ad_interstitial_script || '',
            ad_preroll_enabled: Boolean(cfg.ad_preroll_enabled),
            ad_preroll_url: cfg.ad_preroll_url || '',
            ad_midroll_enabled: Boolean(cfg.ad_midroll_enabled),
            ad_midroll_url: cfg.ad_midroll_url || '',
            ad_midroll_percent: String(cfg.ad_midroll_percent ?? '50'),
            ad_postroll_enabled: Boolean(cfg.ad_postroll_enabled),
            ad_postroll_url: cfg.ad_postroll_url || '',
          }
        : null
    );
  }, []);

  useEffect(() => {
    if (selectedTitle && playingChapter) {
      setWatchHistoryState(markChapterWatched(selectedTitle, playingChapter));
    }
  }, [selectedTitle, playingChapter]);

  useEffect(() => {
    const readExtAds = () => {
      try {
        const raw = localStorage.getItem('kronoanime_admin_ext_config_v1');
        return raw ? JSON.parse(raw) : {};
      } catch {
        return {};
      }
    };

    const pickPublicConfig = (row) => {
      const ext = readExtAds();
      return row
        ? {
            id: row.id,
            banner_activo: Boolean(row.banner_activo),
            banner_texto: row.banner_texto || '',
            modo_mantenimiento: Boolean(row.modo_mantenimiento),
            ad_banner_script: row.ad_banner_script || ext.ad_banner_script || '',
            ad_interstitial_script: row.ad_interstitial_script || ext.ad_interstitial_script || '',
            ad_preroll_enabled: Boolean(row.ad_preroll_enabled ?? ext.ad_preroll_enabled),
            ad_preroll_url: row.ad_preroll_url || ext.ad_preroll_url || '',
            ad_midroll_enabled: Boolean(row.ad_midroll_enabled ?? ext.ad_midroll_enabled),
            ad_midroll_url: row.ad_midroll_url || ext.ad_midroll_url || '',
            ad_midroll_percent: String(row.ad_midroll_percent ?? ext.ad_midroll_percent ?? '50'),
            ad_postroll_enabled: Boolean(row.ad_postroll_enabled ?? ext.ad_postroll_enabled),
            ad_postroll_url: row.ad_postroll_url || ext.ad_postroll_url || '',
          }
        : null;
    };

    const loadPublicConfig = async () => {
      let res = await supabase
        .from("configuracion_app")
        .select("id, banner_activo, banner_texto, modo_mantenimiento, ad_banner_script, ad_interstitial_script, ad_preroll_enabled, ad_preroll_url, ad_midroll_enabled, ad_midroll_url, ad_midroll_percent, ad_postroll_enabled, ad_postroll_url")
        .eq("id", 1)
        .maybeSingle();

      if (res.error && (res.error.code === "42703" || res.error.code === "PGRST204")) {
        res = await supabase
          .from("configuracion_app")
          .select("id, banner_activo, banner_texto, modo_mantenimiento")
          .eq("id", 1)
          .maybeSingle();
      }
      if (!res.error && res.data) {
        setLiveAppConfig(pickPublicConfig(res.data));
      }
    };

    loadPublicConfig();

    const channel = supabase
      .channel("configuracion_app_live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "configuracion_app", filter: "id=eq.1" },
        (payload) => {
          if (payload.new) setLiveAppConfig(pickPublicConfig(payload.new));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const catalogById = useMemo(() => {
    const map = new Map();
    catalog.forEach((item) => map.set(String(item.id), item));
    return map;
  }, [catalog]);

  const featuredItem = useMemo(
    () => catalog.find((item) => item.en_portada) || catalog[0] || null,
    [catalog]
  );

  const availableGenres = useMemo(() => {
    const set = new Set();
    catalog.forEach((item) => {
      if (item.genero) {
        item.genero.split(/[,·/|]/).forEach((g) => {
          const clean = g.trim();
          if (clean) set.add(clean);
        });
      }
    });
    return ['Todos', ...Array.from(set)];
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = catalog.filter((item) => {
      const matchesType =
        typeFilter === 'Todos' ||
        (item.tipo || '').toLowerCase() === typeFilter.toLowerCase();
      if (!matchesType) return false;

      const matchesGenre =
        genreFilter === 'Todos' ||
        (item.genero || '').toLowerCase().includes(genreFilter.toLowerCase());
      if (!matchesGenre) return false;

      if (!query) return true;
      return (
        (item.titulo || '').toLowerCase().includes(query) ||
        (item.genero || '').toLowerCase().includes(query) ||
        (item.descripcion || '').toLowerCase().includes(query)
      );
    });

    if (sortBy === 'rating') {
      return [...list].sort((a, b) => (Number(b.calificacion) || 0) - (Number(a.calificacion) || 0));
    }
    if (sortBy === 'az') {
      return [...list].sort((a, b) => (a.titulo || '').localeCompare(b.titulo || ''));
    }
    return list;
  }, [catalog, searchQuery, typeFilter, genreFilter, sortBy]);

  useEffect(() => {
    setVisibleCatalogLimit(CATALOG_BATCH_SIZE);
  }, [searchQuery, typeFilter, genreFilter, sortBy]);

  const displayedCatalog = useMemo(
    () =>
      filteredCatalog.length > visibleCatalogLimit
        ? filteredCatalog.slice(0, visibleCatalogLimit)
        : filteredCatalog,
    [filteredCatalog, visibleCatalogLimit]
  );

  const handleLoadMoreCatalog = useCallback(() => {
    setVisibleCatalogLimit((prev) => prev + CATALOG_BATCH_SIZE);
  }, []);

  const handleRemoveContinueWatching = useCallback((animeId) => {
    setWatchHistoryState(removeFromContinueWatching(animeId));
  }, []);

  const handleSaveHomeScrollY = useCallback((y) => {
    homeScrollYRef.current = y;
  }, []);

  const handleChangeTab = useCallback(
    (tab) => {
      if (tab === 'admin' && !isAdmin) return;
      if (tab === activeTab) return;
      if (activeTab === 'inicio' && typeof window !== 'undefined') {
        homeScrollYRef.current = window.scrollY || 0;
      }
      if (activeTab === 'inicio' && tab !== 'inicio') {
        pushHistoryState({ modal: 'tab', tab });
      } else if (
        activeTab !== 'inicio' &&
        tab === 'inicio' &&
        typeof window !== 'undefined' &&
        window.history?.state?.modal === 'tab'
      ) {
        skipNextPopRef.current += 1;
        try {
          window.history.back();
        } catch {
          skipNextPopRef.current = Math.max(0, skipNextPopRef.current - 1);
        }
      }
      if (tab !== 'inicio' && typeof window !== 'undefined') {
        window.scrollTo(0, 0);
      }
      setActiveTab(tab);
    },
    [activeTab, isAdmin, pushHistoryState]
  );

  const handleOpenRequestSupport = useCallback(() => {
    setSupportModal({
      open: true,
      category: 'Pedir Anime o Película',
      title: searchQuery.trim(),
      episode: '',
    });
  }, [searchQuery]);

  const handlePlayRandom = useCallback(() => {
    const pool = catalog.length > 0 ? catalog : [];
    if (pool.length === 0) return;
    const randomItem = pool[Math.floor(Math.random() * pool.length)];
    if (randomItem) {
      handleOpenTitle(randomItem);
    }
  }, [catalog, handleOpenTitle]);

  const relatedTitles = useMemo(() => {
    if (!selectedTitle) return [];
    const currentId = String(selectedTitle.id);
    const genres = String(selectedTitle.genero || '')
      .toLowerCase()
      .split(/[,·/|]/)
      .map((g) => g.trim())
      .filter(Boolean);

    const others = catalog.filter((item) => String(item.id) !== currentId);
    if (genres.length === 0) return others.slice(0, 6);

    const matching = others.filter((item) => {
      const gStr = String(item.genero || '').toLowerCase();
      return genres.some((g) => gStr.includes(g));
    });
    return (matching.length >= 3 ? matching : [...matching, ...others.filter((x) => !matching.includes(x))]).slice(0, 6);
  }, [catalog, selectedTitle]);

  const nextChapter = useMemo(() => {
    if (!playingChapter || !Array.isArray(titleChapters) || titleChapters.length === 0) {
      return null;
    }
    const idx = titleChapters.findIndex((c) => String(c.id) === String(playingChapter.id));
    return idx >= 0 && idx + 1 < titleChapters.length ? titleChapters[idx + 1] : null;
  }, [playingChapter, titleChapters]);

  const trendingItems = useMemo(
    () =>
      [...catalog]
        .sort((a, b) => (Number(b.calificacion) || 0) - (Number(a.calificacion) || 0))
        .slice(0, 10),
    [catalog]
  );

  const featuredItems = useMemo(() => {
    const pinned = catalog.filter((item) => item.en_portada);
    const pool = [...pinned, ...trendingItems.filter((t) => !pinned.some((p) => String(p.id) === String(t.id)))];
    return pool.slice(0, 5);
  }, [catalog, trendingItems]);

  const recommendedItems = useMemo(() => {
    if (catalog.length === 0) return [];
    const seenIds = new Set([
      ...watchlistIds.map(String),
      ...(watchHistoryState.continueWatching || []).map((e) => String(e.animeId)),
    ]);
    const favGenres = new Set();
    seenIds.forEach((id) => {
      const it = catalogById.get(id);
      if (it?.genero) {
        it.genero.split(/[,·/|]/).forEach((g) => {
          const clean = g.trim().toLowerCase();
          if (clean) favGenres.add(clean);
        });
      }
    });
    if (favGenres.size === 0) {
      return [...catalog].slice(0, 10);
    }
    const candidates = catalog.filter((item) => {
      if (seenIds.has(String(item.id))) return false;
      const gStr = String(item.genero || '').toLowerCase();
      for (const g of favGenres) {
        if (gStr.includes(g)) return true;
      }
      return false;
    });
    return (candidates.length >= 4 ? candidates : trendingItems).slice(0, 12);
  }, [catalog, catalogById, watchlistIds, watchHistoryState.continueWatching, trendingItems]);

  const movieItems = useMemo(
    () =>
      catalog
        .filter((item) => String(item.tipo || '').toLowerCase().includes('pel'))
        .slice(0, 15),
    [catalog]
  );

  const recentReleases = useMemo(
    () =>
      [...catalog]
        .sort((a, b) => (Number(b.anio) || 0) - (Number(a.anio) || 0))
        .slice(0, 10),
    [catalog]
  );

  const watchlistItems = useMemo(
    () => catalog.filter((item) => watchlistSet.has(String(item.id))),
    [catalog, watchlistSet]
  );

  const displayName = useMemo(() => {
    if (user?.user_metadata?.username) return user.user_metadata.username;
    if (user?.email) return user.email.split('@')[0];
    return 'Otaku';
  }, [user]);

  const greetingText = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Buenos días,';
    if (hour < 19) return 'Buenas tardes,';
    return 'Buenas noches,';
  }, []);

  useEffect(() => {
    if (!authReady) return undefined;
    const fadeTimer = setTimeout(() => {
      setIntroState((prev) => (prev === 'visible' ? 'fading' : prev));
    }, 2600);
    const doneTimer = setTimeout(() => {
      setIntroState('done');
    }, 3100);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [authReady]);

  if (!authReady) {
    return <NetflixIntroSplash />;
  }

  if (!user && !isGuest) {
    return (
      <>
        {introState !== 'done' && (
          <NetflixIntroSplash fading={introState === 'fading'} />
        )}
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center">
              <div className="w-6 h-6 rounded-full border-2 border-rose-500 border-t-transparent animate-spin" />
            </div>
          }
        >
          <AuthScreen
            onGuestAccess={() => setIsGuest(true)}
            onAuthSuccess={(authedUser) => syncUserSession(authedUser, { isFreshSignIn: true })}
          />
        </Suspense>
      </>
    );
  }

  return (
    <div
      onContextMenu={(e) => {
        const tag = String(e.target?.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          if (tag === 'img' || tag === 'video' || tag === 'a' || e.target?.closest?.('a')) {
            e.preventDefault();
          }
        }
      }}
      className="min-h-screen bg-[#0a0a0a] text-white select-none"
    >
      {introState !== 'done' && (
        <NetflixIntroSplash fading={introState === 'fading'} />
      )}
      {/* Cabecera estilo Netflix */}
      <header className="sticky top-0 z-20 bg-black/95 backdrop-blur-md border-b border-white/10 pt-[env(safe-area-inset-top)]">
        <div className="max-w-3xl mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab('inicio');
              setSearchOpen(false);
              setSearchQuery('');
            }}
            className="flex items-center gap-2 shrink-0"
          >
            <span className="w-8 h-8 rounded-md bg-[#E50914] text-white font-black text-lg flex items-center justify-center leading-none shrink-0">
              K
            </span>
            <span className="font-black text-base tracking-tight text-white">
              Krono<span className="text-[#E50914]">Anime</span>
            </span>
          </button>

          <div className="flex items-center gap-2">
            {activeTab === 'inicio' && (
              <button
                type="button"
                aria-label="Buscar"
                onClick={() => {
                  setSearchOpen((prev) => {
                    if (prev) setSearchQuery('');
                    return !prev;
                  });
                }}
                className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
                  searchOpen || searchQuery
                    ? 'bg-rose-600 text-white'
                    : 'text-zinc-200 hover:bg-white/10'
                }`}
              >
                {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => handleChangeTab('admin')}
                className={`shrink-0 px-2.5 py-1.5 rounded-md text-[11px] font-bold flex items-center gap-1 border transition-colors ${
                  activeTab === 'admin'
                    ? 'bg-amber-500 text-black border-amber-400'
                    : 'bg-[#161616] text-amber-300 border-amber-500/40 hover:bg-amber-500/15'
                }`}
              >
                <Shield className="w-3 h-3" />
                Admin
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSupportJoxModal(true)}
              className="shrink-0 px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 transition-colors"
            >
              <Heart className="w-3 h-3 fill-white" />
              Apoya
            </button>

            {!user ? (
              <button
                type="button"
                onClick={() => setIsGuest(false)}
                className="px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white shrink-0"
              >
                Entrar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleChangeTab('mas')}
                aria-label="Perfil"
                className="w-8 h-8 rounded-md bg-sky-600 flex items-center justify-center text-xs font-extrabold text-white uppercase shrink-0"
              >
                {displayName.slice(0, 1)}
              </button>
            )}
          </div>
        </div>

        {/* Barra de búsqueda desplegable */}
        {activeTab === 'inicio' && searchOpen && (
          <div className="max-w-3xl mx-auto px-4 pb-3 animate-cascade-up">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar anime, película o género..."
                className="w-full bg-[#161616] border border-white/15 rounded-2xl pl-10 pr-9 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500/60"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {availableGenres.length > 1 && !searchQuery && (
              <div className="flex flex-nowrap items-center gap-1.5 ka-h-scroll pt-2 pb-0.5 no-scrollbar">
                {availableGenres.slice(1, 10).map((genre) => (
                  <button
                    key={`search-chip-${genre}`}
                    type="button"
                    onClick={() => setSearchQuery(genre)}
                    style={{ touchAction: 'pan-x pan-y' }}
                    className="px-2.5 py-1 rounded-full bg-[#161616] hover:bg-white/10 border border-white/10 text-[11px] text-zinc-300 shrink-0 transition-colors"
                  >
                    {genre}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </header>

      {isOffline && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-1.5 text-center text-[11px] font-medium text-amber-300">
          Modo sin conexión · Puedes explorar la app, pero necesitas internet para ver videos
        </div>
      )}

      {updateAvailable && (
        <div className="bg-[#E50914]/15 border-b border-[#E50914]/30 px-4 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-zinc-100">
            Nueva versión <strong>v{updateAvailable.version}</strong> disponible
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={updateAvailable.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-md bg-[#E50914] text-white font-bold"
            >
              Actualizar
            </a>
            <button
              type="button"
              onClick={() => setUpdateAvailable(null)}
              className="text-zinc-400 hover:text-white px-1"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {adRewardAlert && (
        <div
          onClick={() => setAdRewardAlert(null)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#161616] border border-white/15 rounded-3xl p-6 text-center space-y-4 shadow-2xl"
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto text-xl">
              🎬
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white">Video bloqueado</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">{adRewardAlert}</p>
            </div>
            <button
              type="button"
              onClick={() => setAdRewardAlert(null)}
              className="w-full py-2.5 rounded-xl bg-white text-black text-xs font-bold hover:bg-zinc-200 transition-colors"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {offlineVideoAlert && (
        <div
          onClick={() => setOfflineVideoAlert(false)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#161616] border border-white/15 rounded-3xl p-6 text-center space-y-4 shadow-2xl"
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto text-xl">
              📡
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white">Sin conexión a internet</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Puedes navegar por el catálogo, revisar tu Mi Lista y cambiar tus ajustes sin datos, pero necesitas conectarte a Wi-Fi o datos móviles para reproducir este episodio.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOfflineVideoAlert(false)}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white transition"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      <main className="max-w-3xl mx-auto px-4 pt-4 pb-28">
        <ErrorBoundary onReset={() => setActiveTab('inicio')}>
          {activeTab === 'inicio' && (
            <HomeView
              liveAppConfig={liveAppConfig}
              searchQuery={searchQuery}
              greetingText={greetingText}
              displayName={displayName}
              featuredItem={featuredItem}
              featuredItems={featuredItems}
              watchlistSet={watchlistSet}
              isDataSaver={isDataSaver}
              continueWatching={watchHistoryState.continueWatching}
              catalogById={catalogById}
              chapterProgress={watchHistoryState.chapterProgress}
              trendingItems={trendingItems}
              recommendedItems={recommendedItems}
              movieItems={movieItems}
              recentReleases={recentReleases}
              sortBy={sortBy}
              typeFilter={typeFilter}
              genreFilter={genreFilter}
              availableGenres={availableGenres}
              loadingCatalog={loadingCatalog}
              filteredCatalogCount={filteredCatalog.length}
              displayedCatalog={displayedCatalog}
              hasMoreCatalog={filteredCatalog.length > visibleCatalogLimit}
              initialScrollY={homeScrollYRef.current}
              onSaveScrollY={handleSaveHomeScrollY}
              onOpenTitle={handleOpenTitle}
              onPlayFeatured={handlePlayFeatured}
              onPlayRandom={handlePlayRandom}
              onToggleWatchlist={toggleWatchlist}
              onRemoveContinueWatching={handleRemoveContinueWatching}
              onChangeSortBy={setSortBy}
              onChangeTypeFilter={setTypeFilter}
              onChangeGenreFilter={setGenreFilter}
              onLoadMoreCatalog={handleLoadMoreCatalog}
              onOpenRequestSupport={handleOpenRequestSupport}
            />
          )}

        {activeTab === 'milista' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-rose-400" />
                Mi Lista
              </h2>
              <span className="text-xs text-zinc-500">{watchlistItems.length} guardados</span>
            </div>

            {watchlistItems.length === 0 ? (
              <div className="bg-[#161616] border border-white/10 rounded-3xl p-10 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-300">Tu Mi Lista está vacía</p>
                <p className="text-xs text-zinc-500">
                  Marca cualquier anime o película desde Inicio para guardarlo en Mi Lista.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
                {watchlistItems.map((item) => (
                  <TitleCard
                    key={item.id}
                    item={item}
                    isWatchlisted
                    isDataSaver={isDataSaver}
                    onOpen={handleOpenTitle}
                    onToggleWatchlist={toggleWatchlist}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'ajustes' && (
          <Suspense
            fallback={
              <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-xs text-zinc-400">
                Cargando ajustes...
              </div>
            }
          >
            <SettingsView
              onOpenSupportJox={() => setShowSupportJoxModal(true)}
              onOpenSupport={() =>
                setSupportModal({ open: true, category: '', title: '', episode: '' })
              }
              onSyncThemePrefs={handleSyncThemePrefs}
              onClearWatchHistory={handleClearWatchHistory}
            />
          </Suspense>
        )}

        {activeTab === 'mas' && (
          <Suspense
            fallback={
              <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-xs text-zinc-400">
                Cargando perfil...
              </div>
            }
          >
            <MoreView
              user={user}
              userRole={userRole}
              isAdmin={isAdmin}
              isGuest={isGuest}
              watchedChapters={watchHistoryState.watchedChapters}
              chapterProgress={watchHistoryState.chapterProgress}
              catalogCount={catalog.length}
              watchlistCount={watchlistIds.length}
              supabaseError={supabaseError}
              onOpenAuth={() => setIsGuest(false)}
              onOpenWatchlist={() => handleChangeTab('milista')}
              onOpenSettings={() => handleChangeTab('ajustes')}
              onOpenSupportJox={() => setShowSupportJoxModal(true)}
              onOpenSupport={() =>
                setSupportModal({ open: true, category: '', title: '', episode: '' })
              }
              onOpenAdmin={() => {
                if (isAdmin) setActiveTab('admin');
              }}
              onSyncProfilePrefs={handleSyncProfilePrefs}
              onSignOut={handleSignOut}
            />
          </Suspense>
        )}

        {activeTab === 'admin' && isAdmin && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setActiveTab('mas')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#161616] hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver a Perfil
            </button>
            <Suspense
              fallback={
                <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-xs text-zinc-400">
                  Cargando Panel de Administración...
                </div>
              }
            >
              <AdminPanel
                isAdmin={isAdmin}
                catalog={catalog}
                onRefreshCatalog={handleRefreshCatalog}
                onCatalogChange={handleCatalogChange}
                onAppConfigChange={handleAppConfigChange}
              />
            </Suspense>
          </div>
        )}
        </ErrorBoundary>
      </main>

      <BottomNav activeTab={activeTab} onChangeTab={handleChangeTab} />

      {selectedTitle && (
        <Suspense fallback={null}>
          <TitleDetailModal
            item={selectedTitle}
            chapters={titleChapters}
            loadingChapters={loadingChapters}
            isWatchlisted={watchlistSet.has(String(selectedTitle.id))}
            relatedTitles={relatedTitles}
            watchedChapters={watchHistoryState.watchedChapters}
            chapterProgress={watchHistoryState.chapterProgress}
            onClose={handleCloseDetailModal}
            onToggleWatchlist={toggleWatchlist}
            onPlayChapter={handleRequestPlayChapter}
            onSelectTitle={handleOpenTitle}
          />
        </Suspense>
      )}

      {playingChapter && (
        <Suspense fallback={null}>
          <VideoPlayerModal
            title={selectedTitle}
            chapter={playingChapter}
            chapters={titleChapters}
            nextChapter={nextChapter}
            autoNextEpisode={playerPrefs.autoNextEpisode}
            skipIntroButton={playerPrefs.skipIntroButton}
            disableAds={isAdmin}
            watermarkText={user ? `${displayName} · ${String(user.id).slice(0, 6)}` : ''}
            adConfig={isAdmin ? null : liveAppConfig}
            isMinimized={isPlayerMinimized}
            onMinimize={() => setIsPlayerMinimized(true)}
            onMaximize={() => setIsPlayerMinimized(false)}
            playerControlRef={playerControlRef}
            onSaveProgress={handleSaveChapterProgress}
            onPlayChapter={handleRequestPlayChapter}
            onOpenSupport={({ animeTitle, chapterTitle }) => {
              setSupportModal({
                open: true,
                category: 'Reportar fallo o enlace caído',
                title: animeTitle || '',
                episode: chapterTitle || '',
              });
            }}
            onClose={handleClosePlayerModal}
          />
        </Suspense>
      )}

      {supportModal.open && (
        <Suspense fallback={null}>
          <SupportInboxModal
            open={supportModal.open}
            initialCategory={supportModal.category}
            initialTitle={supportModal.title}
            initialEpisode={supportModal.episode}
            user={user}
            onClose={() => setSupportModal((prev) => ({ ...prev, open: false }))}
          />
        </Suspense>
      )}

      {exitToastVisible && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#161616]/95 border border-white/15 text-xs font-medium text-zinc-100 shadow-xl pointer-events-none whitespace-nowrap">
          Presiona atrás otra vez para salir
        </div>
      )}

      {showSupportJoxModal && (
        <Suspense fallback={null}>
          <SupportJoxModal
            open={showSupportJoxModal}
            userEmail={user?.email}
            onClose={() => setShowSupportJoxModal(false)}
            onRequireAuth={() => setIsGuest(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
