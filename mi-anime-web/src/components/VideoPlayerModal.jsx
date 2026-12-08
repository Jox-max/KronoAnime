import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  FastForward,
  Flag,
  ListVideo,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Unlock,
  X,
} from 'lucide-react';
import AdsterraBanner from './AdsterraBanner';
import { cleanupAdNodes, recordAdImpression } from '../lib/adManager';
import { formatChapterDisplayTitle, parseVideoSource } from '../lib/videoUtils';
import { getChapterSavedTime } from '../lib/watchHistory';

const PREROLL_SECONDS = 30;
const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];
const WATERMARK_CORNERS = [
  'top-4 left-4',
  'top-4 right-4',
  'bottom-24 left-4',
  'bottom-24 right-4',
];

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function isVideoFileUrl(url) {
  return /\.(mp4|webm|ogg)(\?.*)?$/i.test(String(url || '').trim());
}

export default function VideoPlayerModal({
  title,
  chapter,
  chapters = [],
  nextChapter = null,
  autoNextEpisode = true,
  skipIntroButton = true,
  disableAds = false,
  watermarkText = '',
  adConfig = null,
  isMinimized = false,
  onMinimize,
  onMaximize,
  playerControlRef,
  onSaveProgress,
  onPlayChapter,
  onOpenSupport,
  onClose,
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const hideTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const tapTimerRef = useRef(null);
  const lastTapRef = useRef({ time: 0, x: 0 });
  const lastLocalSaveRef = useRef(0);
  const lastRemoteSaveRef = useRef(0);
  const progressSnapshotRef = useRef({ chapterId: null, currentTime: 0, duration: 0 });
  const resumeAtRef = useRef(0);
  const adSlotRef = useRef(null);
  const isLockedRef = useRef(false);
  const showControlsRef = useRef(true);
  const lastUiSecondRef = useRef(-1);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isLandscapeFill, setIsLandscapeFill] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [toastMsg, setToastMsg] = useState('');
  const [resolvedSrc, setResolvedSrc] = useState('');
  const [watermarkCornerIdx, setWatermarkCornerIdx] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showRemainingTime, setShowRemainingTime] = useState(false);
  const [episodesDrawerOpen, setEpisodesDrawerOpen] = useState(false);
  const [miniPos, setMiniPos] = useState(null);
  const dragRef = useRef(null);
  const didDragRef = useRef(false);

  // Pre-roll máximo de 30 segundos cada vez que se inicia cualquier episodio
  const [activeAdCut, setActiveAdCut] = useState(null);
  const [adSkipSeconds, setAdSkipSeconds] = useState(PREROLL_SECONDS);

  useEffect(() => {
    isLockedRef.current = isLocked;
  }, [isLocked]);

  useEffect(() => {
    showControlsRef.current = showControls;
    if (showControls && videoRef.current) {
      const t = videoRef.current.currentTime;
      if (Number.isFinite(t)) {
        setCurrentTime(t);
      }
    }
  }, [showControls]);

  const triggerToast = useCallback((msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 1800);
  }, []);

  const persistProgress = useCallback(
    (chapId, time, dur, { syncRemote = false } = {}) => {
      if (!chapId || !Number.isFinite(time) || time < 1) return;
      onSaveProgress?.(chapId, time, dur, { syncRemote });
    },
    [onSaveProgress]
  );

  const clearVideoSourceDom = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      try {
        if (!v.paused) v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {}
    }
    setResolvedSrc('');
  }, []);

  const flushVideoAndExitFullscreen = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      try {
        if (!v.paused) v.pause();
      } catch {}
      const t =
        Number.isFinite(v.currentTime) && v.currentTime > 0
          ? v.currentTime
          : progressSnapshotRef.current.currentTime;
      const d =
        Number.isFinite(v.duration) && v.duration > 0
          ? v.duration
          : progressSnapshotRef.current.duration;
      persistProgress(progressSnapshotRef.current.chapterId, t, d, { syncRemote: true });
    } else if (progressSnapshotRef.current.chapterId) {
      persistProgress(
        progressSnapshotRef.current.chapterId,
        progressSnapshotRef.current.currentTime,
        progressSnapshotRef.current.duration,
        { syncRemote: true }
      );
    }

    clearVideoSourceDom();

    if (document.fullscreenElement) {
      if (screen.orientation?.unlock) {
        try {
          screen.orientation.unlock();
        } catch {}
      }
      document.exitFullscreen().catch(() => {});
    } else if (screen.orientation?.unlock) {
      try {
        screen.orientation.unlock();
      } catch {}
    }
  }, [persistProgress, clearVideoSourceDom]);

  useEffect(() => {
    if (!playerControlRef) return undefined;
    playerControlRef.current = {
      pauseAndSaveProgress: flushVideoAndExitFullscreen,
      isLocked: () => isLockedRef.current,
      notifyLocked: () => triggerToast('Pantalla bloqueada'),
    };
    return () => {
      if (playerControlRef.current?.pauseAndSaveProgress === flushVideoAndExitFullscreen) {
        playerControlRef.current = null;
      }
    };
  }, [playerControlRef, flushVideoAndExitFullscreen, triggerToast]);

  const handleClose = useCallback(() => {
    if (isLockedRef.current) {
      triggerToast('Desbloquea el candado para salir');
      return;
    }
    cleanupAdNodes();
    setActiveAdCut(null);
    flushVideoAndExitFullscreen();
    onClose?.();
  }, [flushVideoAndExitFullscreen, onClose, triggerToast]);

  const resetHideTimer = useCallback(() => {
    setShowControls(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setShowControls(false);
      }
    }, 3000);
  }, []);

  useEffect(() => {
    if (!chapter || !watermarkText) return undefined;
    const timer = setInterval(() => {
      setWatermarkCornerIdx((prev) => (prev + 1) % WATERMARK_CORNERS.length);
    }, 90000);
    return () => clearInterval(timer);
  }, [chapter, watermarkText]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsLandscapeFill(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!chapter) return undefined;
    document.body.style.overflow = isMinimized ? '' : 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [chapter, isMinimized]);

  useEffect(() => {
    if (!chapter) return undefined;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        const v = videoRef.current;
        if (v && !v.paused && document.pictureInPictureEnabled && !document.pictureInPictureElement) {
          v.requestPictureInPicture?.().catch(() => {});
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [chapter]);

  useEffect(() => {
    if (!chapter) return undefined;

    const handleKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        if (isLockedRef.current) {
          e.preventDefault();
          triggerToast('Pantalla bloqueada');
          return;
        }
        handleClose();
        return;
      }

      if (isLockedRef.current) return;

      const video = videoRef.current;
      if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        togglePlay();
        resetHideTimer();
      } else if (e.key === 'ArrowLeft' && video) {
        e.preventDefault();
        video.currentTime = Math.max(0, (video.currentTime || 0) - 10);
        triggerToast('-10s');
        resetHideTimer();
      } else if (e.key === 'ArrowRight' && video) {
        e.preventDefault();
        const dur = Number.isFinite(video.duration) ? video.duration : Infinity;
        video.currentTime = Math.min(dur, (video.currentTime || 0) + 10);
        triggerToast('+10s');
        resetHideTimer();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreenLandscape();
      } else if ((e.key === 'm' || e.key === 'M') && video) {
        e.preventDefault();
        video.muted = !video.muted;
        triggerToast(video.muted ? 'Silenciado' : 'Audio activado');
        resetHideTimer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    resetHideTimer();

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      cleanupAdNodes();
      flushVideoAndExitFullscreen();
    };
  }, [chapter, handleClose, resetHideTimer, flushVideoAndExitFullscreen, triggerToast]);

  const source = useMemo(
    () => parseVideoSource(chapter?.video_url),
    [chapter?.video_url]
  );

  const formattedTitle = useMemo(
    () => (chapter ? formatChapterDisplayTitle(chapter, title?.titulo) : ''),
    [chapter, title?.titulo]
  );

  // Iniciar Pre-roll de 30 segundos máximo cada vez que se inicia cualquier video o episodio
  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
    setIsLocked(false);
    isLockedRef.current = false;
    setIsLandscapeFill(false);
    setShowControls(true);
    showControlsRef.current = true;
    lastUiSecondRef.current = -1;
    setActiveAdCut(null);
    lastLocalSaveRef.current = 0;
    lastRemoteSaveRef.current = 0;
    resumeAtRef.current = 0;
    progressSnapshotRef.current = {
      chapterId: chapter?.id || null,
      currentTime: 0,
      duration: 0,
    };

    if (!chapter) {
      setIsPlaying(false);
      setResolvedSrc('');
      return undefined;
    }

    const srcInfo = parseVideoSource(chapter.video_url);
    const directUrl = srcInfo.isDirectVideo && srcInfo.embedUrl ? srcInfo.embedUrl : '';

    if (disableAds) {
      cleanupAdNodes();
      setActiveAdCut(null);
      setResolvedSrc(directUrl);
      setIsPlaying(Boolean(directUrl));
      return undefined;
    }

    const preUrl = String(adConfig?.ad_preroll_url || '').trim();
    const preScript = String(adConfig?.ad_interstitial_script || '').trim();

    setIsPlaying(false);
    recordAdImpression('preroll', false);
    setActiveAdCut({ type: 'preroll', url: preUrl, script: preScript });
    setAdSkipSeconds(PREROLL_SECONDS);

    // Streaming directo por Range HTTP en lugar de descargar todo el video a un Blob en RAM
    setResolvedSrc(directUrl);

    return undefined;
  }, [chapter?.id, chapter?.video_url, disableAds, adConfig?.ad_preroll_url, adConfig?.ad_interstitial_script]);

  const finishAdCut = useCallback(() => {
    setActiveAdCut(null);
    cleanupAdNodes();

    const v = videoRef.current;
    if (v && chapter) {
      const targetTime = getChapterSavedTime(chapter.id);
      if (!v.getAttribute('src') && resolvedSrc) {
        v.setAttribute('src', resolvedSrc);
        v.load();
      }
      if (targetTime >= 1) {
        try {
          v.currentTime = targetTime;
        } catch {}
      }
      v.play().catch(() => {});
      setIsPlaying(true);
    }
    resetHideTimer();
  }, [chapter, resolvedSrc, resetHideTimer]);

  // Cuenta regresiva de 30 segundos para el Pre-roll
  useEffect(() => {
    if (!activeAdCut) return undefined;
    setAdSkipSeconds(PREROLL_SECONDS);
    const timer = setInterval(() => {
      setAdSkipSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeAdCut]);

  useEffect(() => {
    if (activeAdCut && adSkipSeconds === 0) {
      finishAdCut();
    }
  }, [activeAdCut, adSkipSeconds, finishAdCut]);

  useEffect(() => {
    if (activeAdCut && videoRef.current && !videoRef.current.paused) {
      try {
        videoRef.current.pause();
      } catch {}
    }
  }, [activeAdCut]);

  useEffect(() => {
    if (!activeAdCut || !adSlotRef.current || isVideoFileUrl(activeAdCut.url)) return;
    const el = adSlotRef.current;
    const rawScript = activeAdCut.script || activeAdCut.url;
    if (!rawScript || /^https?:\/\//i.test(rawScript)) return;
    try {
      el.innerHTML = '';
      const range = document.createRange();
      el.appendChild(range.createContextualFragment(rawScript));
    } catch {}
  }, [activeAdCut]);

  if (!chapter) return null;

  const togglePlay = () => {
    if (isLocked) return;
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (!v.getAttribute('src')) {
        const nextUrl = resolvedSrc || source.embedUrl;
        setResolvedSrc(nextUrl);
        if (nextUrl) {
          v.setAttribute('src', nextUrl);
          v.load();
          if (resumeAtRef.current >= 1) {
            v.currentTime = resumeAtRef.current;
          }
        }
      }
      v.play().catch(() => {});
      setIsPlaying(true);
    } else {
      resumeAtRef.current = v.currentTime || progressSnapshotRef.current.currentTime || 0;
      v.pause();
      setIsPlaying(false);
    }
    resetHideTimer();
  };

  const skipSeconds = (delta) => {
    if (isLocked) return;
    const v = videoRef.current;
    if (!v) return;
    const nextTime = Math.max(0, Math.min(v.duration || duration || 0, v.currentTime + delta));
    v.currentTime = nextTime;
    setCurrentTime(nextTime);
    resumeAtRef.current = nextTime;
    triggerToast(delta > 0 ? `+${delta}s` : `${delta}s`);
    resetHideTimer();
  };

  const cyclePlaybackRate = () => {
    if (isLocked) return;
    const idx = PLAYBACK_RATES.indexOf(playbackRate);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(nextRate);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextRate;
    }
    triggerToast(`Velocidad ${nextRate}x`);
    resetHideTimer();
  };

  const handleSeek = (e) => {
    if (isLocked) return;
    const v = videoRef.current;
    const newTime = Number(e.target.value);
    setCurrentTime(newTime);
    resumeAtRef.current = newTime;
    if (v) v.currentTime = newTime;
    resetHideTimer();
  };

  const toggleFullscreenLandscape = async () => {
    if (isLocked) return;
    const nextLandscape = !isLandscapeFill;
    setIsLandscapeFill(nextLandscape);

    try {
      if (nextLandscape) {
        if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
          await containerRef.current.requestFullscreen().catch(() => {});
        }
        if (screen.orientation?.lock) {
          await screen.orientation.lock('landscape').catch(() => {});
        }
      } else {
        if (screen.orientation?.lock) {
          await screen.orientation.lock('portrait').catch(() => {});
        }
        if (screen.orientation?.unlock) {
          try {
            screen.orientation.unlock();
          } catch {}
        }
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen().catch(() => {});
        }
      }
    } catch {}
    resetHideTimer();
  };

  const handleReportProblem = () => {
    if (isLocked) return;
    const v = videoRef.current;
    if (v && !v.paused) {
      resumeAtRef.current = v.currentTime || progressSnapshotRef.current.currentTime || 0;
      try {
        v.pause();
      } catch {}
      setIsPlaying(false);
    }
    if (document.fullscreenElement) {
      if (screen.orientation?.unlock) {
        try {
          screen.orientation.unlock();
        } catch {}
      }
      document.exitFullscreen().catch(() => {});
    }
    onOpenSupport?.({
      animeTitle: title?.titulo || 'KronoAnime',
      chapterTitle: formattedTitle,
    });
  };

  const handleShieldTap = (e) => {
    e.stopPropagation();
    // Mientras está bloqueado, tocar la pantalla NO hace nada
    if (isLocked) return;

    const now = Date.now();
    const clientX = e.clientX ?? 0;
    const width = containerRef.current?.clientWidth || window.innerWidth || 360;

    if (now - lastTapRef.current.time < 280) {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      lastTapRef.current = { time: 0, x: 0 };
      skipSeconds(clientX < width / 2 ? -10 : 10);
      return;
    }

    lastTapRef.current = { time: now, x: clientX };
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => {
      setShowControls((prev) => {
        const next = !prev;
        if (next) resetHideTimer();
        return next;
      });
    }, 220);
  };

  const watermarkElement = watermarkText ? (
    <div
      className={`pointer-events-none select-none absolute z-20 ${WATERMARK_CORNERS[watermarkCornerIdx]} opacity-20 text-[11px] font-mono text-white tracking-wider drop-shadow`}
    >
      {watermarkText}
    </div>
  ) : null;

  const adProgressPct = Math.min(
    100,
    Math.max(0, ((PREROLL_SECONDS - adSkipSeconds) / PREROLL_SECONDS) * 100)
  );

  const adCutOverlay = activeAdCut ? (
    <div
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="absolute inset-0 z-40 bg-black/95 flex flex-col items-center justify-center p-4 select-none"
    >
      <div className="w-full max-w-lg bg-[#161616] border border-white/15 rounded-3xl overflow-hidden shadow-2xl">
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-bold uppercase tracking-wide">
              Anuncio · 1 de 1
            </span>
            <span className="text-[11px] font-mono text-zinc-300">
              {adSkipSeconds > 0 ? `${adSkipSeconds}s` : 'Listo'}
            </span>
          </div>

          {isVideoFileUrl(activeAdCut.url) ? (
            <video
              src={activeAdCut.url}
              autoPlay
              playsInline
              controlsList="nodownload noplaybackrate"
              onContextMenu={(e) => e.preventDefault()}
              onEnded={finishAdCut}
              onError={finishAdCut}
              className="w-full max-h-[55vh] rounded-2xl bg-black object-contain"
            />
          ) : Boolean(
              (activeAdCut.script || (activeAdCut.url && !/^https?:\/\//i.test(activeAdCut.url))) &&
                String(activeAdCut.script || activeAdCut.url).trim()
            ) ? (
            <div
              ref={adSlotRef}
              className="min-h-[160px] rounded-2xl bg-[#0A0A0A] border border-white/10 p-4 flex flex-col items-center justify-center text-center space-y-2"
            />
          ) : (
            <div className="min-h-[150px] rounded-2xl bg-[#0A0A0A] border border-white/10 p-4 flex flex-col items-center justify-center text-center space-y-3">
              <AdsterraBanner
                isAdFree={false}
                impressionKind="preroll"
                trackOnMount={false}
                includeSocialBar
              />
              <p className="text-xs font-semibold text-white">
                {adSkipSeconds > 0
                  ? `Tu episodio comenzará en ${adSkipSeconds} segundos...`
                  : 'Anuncio finalizado'}
              </p>
            </div>
          )}

          {adSkipSeconds === 0 && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={finishAdCut}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow-lg transition"
              >
                Reproducir capítulo
              </button>
            </div>
          )}
        </div>

        <div className="h-1 w-full bg-white/10">
          <div
            className="h-full bg-amber-400 transition-all duration-1000 ease-linear"
            style={{ width: `${adProgressPct}%` }}
          />
        </div>
      </div>
    </div>
  ) : null;

  if (!source.isDirectVideo) {
    return (
      <div
        ref={containerRef}
        onContextMenu={(e) => e.preventDefault()}
        style={isMinimized ? undefined : { width: '100vw', height: '100dvh' }}
        onClick={isMinimized ? () => onMaximize?.() : undefined}
        className={
          isMinimized
            ? 'fixed bottom-20 right-3 z-50 w-56 aspect-video rounded-xl overflow-hidden shadow-2xl border border-white/20 bg-black flex flex-col select-none cursor-pointer'
            : 'fixed inset-0 w-screen h-dvh z-50 bg-black flex flex-col overflow-hidden overscroll-contain select-none'
        }
      >
        {isMinimized && (
          <div className="absolute inset-0 z-20 flex flex-col justify-between p-1.5 bg-gradient-to-t from-black/70 via-transparent to-black/50 pointer-events-none">
            <div className="flex justify-end">
              <button
                type="button"
                aria-label="Cerrar mini reproductor"
                onClick={(e) => {
                  e.stopPropagation();
                  handleClose();
                }}
                className="pointer-events-auto w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-rose-600 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[10px] font-medium text-white/90 truncate px-1">
              {formattedTitle}
            </p>
          </div>
        )}
        {!isLocked && !isMinimized && (
          <header className="shrink-0 h-12 sm:h-14 px-3 sm:px-5 bg-[#0A0A0A]/95 border-b border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onMinimize || handleClose}
                className="p-2 rounded-xl hover:bg-white/10 text-white transition"
                aria-label="Volver"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <p className="text-xs text-zinc-400 truncate">{title?.titulo || 'KronoAnime'}</p>
                <h2 className="text-sm font-semibold text-white truncate">
                  {formattedTitle}
                </h2>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleReportProblem}
                title="Reportar problema"
                aria-label="Reportar problema"
                className="p-2 rounded-xl bg-[#161616] border border-white/10 text-zinc-200 hover:text-rose-400 transition"
              >
                <Flag className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleFullscreenLandscape}
                title="Pantalla completa horizontal"
                className="p-2 rounded-xl bg-[#161616] border border-white/10 text-zinc-200 hover:text-white transition"
              >
                {isLandscapeFill ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setIsLocked(true)}
                title="Bloquear pantalla"
                className="p-2 rounded-xl bg-[#161616] border border-white/10 text-zinc-200 hover:text-white transition"
              >
                <Unlock className="w-4 h-4" />
              </button>
            </div>
          </header>
        )}

        <div className="relative flex-1 w-full h-full bg-black">
          {!source.isValid ? (
            <div className="w-full h-full flex items-center justify-center p-6 text-center text-sm text-zinc-400">
              No se encontró una URL de video válida para este capítulo.
            </div>
          ) : (
            <iframe
              key={source.embedUrl}
              src={activeAdCut ? 'about:blank' : source.embedUrl}
              title={formattedTitle}
              className={`w-full h-full border-0 ${isLocked ? 'pointer-events-none' : ''}`}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="no-referrer-when-downgrade"
            />
          )}
          {isLocked && (
            <button
              type="button"
              onClick={() => {
                setIsLocked(false);
                triggerToast('Pantalla desbloqueada');
              }}
              title="Desbloquear pantalla"
              className="absolute bottom-6 right-5 z-30 p-3.5 rounded-full bg-black/80 border border-white/25 text-white shadow-xl active:scale-95 transition"
            >
              <Lock className="w-5 h-5" />
            </button>
          )}
          {watermarkElement}
          {episodesDrawerOpen && (
        <div
          onClick={() => setEpisodesDrawerOpen(false)}
          className="absolute inset-0 z-40 bg-black/80 flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs h-full bg-[#141414] border-l border-white/10 flex flex-col"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <span className="text-sm font-bold text-white">
                Episodios ({chapters.length})
              </span>
              <button
                type="button"
                onClick={() => setEpisodesDrawerOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {chapters.map((cap, idx) => {
                const isCurrent = String(cap.id) === String(chapter.id);
                return (
                  <button
                    key={cap.id || idx}
                    type="button"
                    onClick={() => {
                      setEpisodesDrawerOpen(false);
                      if (!isCurrent) onPlayChapter?.(cap);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs transition ${
                      isCurrent
                        ? 'bg-rose-600/20 border-rose-500/50 text-white font-bold'
                        : 'bg-[#0A0A0A] border-white/5 text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    {formatChapterDisplayTitle(cap, title?.titulo || '', idx + 1)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {adCutOverlay}
        </div>
      </div>
    );
  }

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleMiniPointerDown = (e) => {
    if (!isMinimized) return;
    if (e.target.closest('button')) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    didDragRef.current = false;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      width: rect.width,
      height: rect.height,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleMiniPointerMove = (e) => {
    if (!isMinimized || !dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      didDragRef.current = true;
    }
    const maxX = Math.max(0, window.innerWidth - dragRef.current.width);
    const maxY = Math.max(0, window.innerHeight - dragRef.current.height);
    const nextX = Math.min(maxX, Math.max(0, dragRef.current.origX + dx));
    const nextY = Math.min(maxY, Math.max(0, dragRef.current.origY + dy));
    setMiniPos({ x: nextX, y: nextY });
  };

  const handleMiniPointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleMiniPointerDown}
      onPointerMove={handleMiniPointerMove}
      onPointerUp={handleMiniPointerUp}
      onPointerCancel={handleMiniPointerUp}
      style={
        isMinimized
          ? miniPos
            ? { left: `${miniPos.x}px`, top: `${miniPos.y}px`, touchAction: 'none' }
            : { touchAction: 'none' }
          : { width: '100vw', height: '100dvh' }
      }
      className={
        isMinimized
          ? `fixed ${miniPos ? '' : 'bottom-20 right-3'} z-50 w-56 aspect-video rounded-xl overflow-hidden shadow-2xl border border-white/20 bg-black select-none cursor-grab active:cursor-grabbing`
          : 'fixed inset-0 w-screen h-dvh z-50 bg-black select-none overflow-hidden flex items-center justify-center overscroll-contain'
      }
    >
      <video
        ref={videoRef}
        key={chapter.id}
        src={resolvedSrc || undefined}
        preload="metadata"
        autoPlay={!activeAdCut}
        playsInline
        controlsList="nodownload noplaybackrate"
        onContextMenu={(e) => e.preventDefault()}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          const dur = e.currentTarget.duration || 0;
          resumeAtRef.current = t;
          progressSnapshotRef.current = {
            chapterId: chapter.id,
            currentTime: t,
            duration: dur,
          };

          if (showControlsRef.current) {
            const wholeSec = Math.floor(t);
            if (wholeSec !== lastUiSecondRef.current) {
              lastUiSecondRef.current = wholeSec;
              setCurrentTime(t);
            }
          }

          const now = Date.now();
          if (now - lastLocalSaveRef.current >= 5000) {
            lastLocalSaveRef.current = now;
            const shouldSyncRemote = now - lastRemoteSaveRef.current >= 15000;
            if (shouldSyncRemote) lastRemoteSaveRef.current = now;
            persistProgress(chapter.id, t, dur, { syncRemote: shouldSyncRemote });
          }
        }}
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration || 0;
          e.currentTarget.playbackRate = playbackRate;
          setDuration(dur);
          progressSnapshotRef.current = {
            chapterId: chapter.id,
            currentTime: resumeAtRef.current || 0,
            duration: dur,
          };

          const targetSaved =
            resumeAtRef.current >= 1 ? resumeAtRef.current : getChapterSavedTime(chapter.id);
          if (targetSaved >= 1 && (dur === 0 || targetSaved < dur - 15)) {
            e.currentTarget.currentTime = targetSaved;
            setCurrentTime(targetSaved);
            progressSnapshotRef.current.currentTime = targetSaved;
            if (resumeAtRef.current < 1) {
              triggerToast(`Reanudado en ${formatTime(targetSaved)}`);
            }
          }

          if (activeAdCut) {
            try {
              e.currentTarget.pause();
            } catch {}
          }
        }}
        onPlay={(e) => {
          if (activeAdCut) {
            try {
              e.currentTarget.pause();
            } catch {}
            setIsPlaying(false);
            return;
          }
          setIsPlaying(true);
        }}
        onPause={(e) => {
          setIsPlaying(false);
          setShowControls(true);
          const t = e.currentTarget.currentTime;
          const dur = e.currentTarget.duration || 0;
          resumeAtRef.current = t;
          progressSnapshotRef.current = { chapterId: chapter.id, currentTime: t, duration: dur };
          lastLocalSaveRef.current = Date.now();
          lastRemoteSaveRef.current = Date.now();
          persistProgress(chapter.id, t, dur, { syncRemote: true });
        }}
        onEnded={(e) => {
          const dur = e.currentTarget.duration || duration || 0;
          persistProgress(chapter.id, dur, dur, { syncRemote: true });
          setIsPlaying(false);
          if (autoNextEpisode && nextChapter && onPlayChapter) {
            triggerToast(`Siguiente: Ep. ${nextChapter.numero || ''}`);
            onPlayChapter(nextChapter);
          }
        }}
        className={`w-full h-full bg-black transition-all duration-200 pointer-events-none ${
          isLandscapeFill ? 'object-cover' : 'object-contain'
        }`}
      />

      {/* Capa táctil transparente: bloqueada cuando isLocked=true */}
      <div
        onClick={handleShieldTap}
        onContextMenu={(e) => e.preventDefault()}
        className="absolute inset-0 z-10 pointer-events-auto select-none"
      />

      {watermarkElement}

      {toastMsg && (
        <div className="pointer-events-none absolute z-20 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-4 py-2 rounded-full bg-black/80 border border-white/15 text-white text-xs font-semibold tracking-wide">
          {toastMsg}
        </div>
      )}

      {/* Bloqueado: solo se ve el botón del Candado para desbloquear */}
      {isLocked && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsLocked(false);
            triggerToast('Pantalla desbloqueada');
            resetHideTimer();
          }}
          className="absolute bottom-6 right-5 z-30 p-3.5 rounded-full bg-black/80 border border-white/30 text-white shadow-xl active:scale-95 transition"
          title="Desbloquear pantalla"
          aria-label="Desbloquear pantalla"
        >
          <Lock className="w-5 h-5" />
        </button>
      )}

      {/* Barra superior limpia (sin textos técnicos ni botones extra) */}
      {isMinimized && (
        <div
          onClick={() => {
            if (!didDragRef.current) onMaximize?.();
          }}
          className="absolute inset-0 z-30 flex flex-col justify-between p-1.5 bg-gradient-to-t from-black/75 via-transparent to-black/50 cursor-pointer"
        >
          <div className="flex justify-end">
            <button
              type="button"
              aria-label="Cerrar mini reproductor"
              onClick={(e) => {
                e.stopPropagation();
                handleClose();
              }}
              className="w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-rose-600 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[10px] font-medium text-white/90 truncate px-1">
            {formattedTitle}
          </p>
        </div>
      )}

      {!isLocked && !isMinimized && showControls && !activeAdCut && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-0 inset-x-0 z-20 bg-gradient-to-b from-black/85 via-black/40 to-transparent pt-[max(0.75rem,env(safe-area-inset-top))] pb-7 px-4 flex items-center gap-3"
        >
          <button
            type="button"
            onClick={onMinimize || handleClose}
            className="p-2 rounded-full hover:bg-white/10 text-white active:scale-95 transition"
            aria-label="Volver"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm sm:text-base font-semibold text-white truncate">
              {title?.titulo || 'KronoAnime'}
            </h2>
            <p className="text-xs text-zinc-300 truncate">
              {formattedTitle}
            </p>
          </div>
          {!source.isEmbed && (
            <button
              type="button"
              onClick={cyclePlaybackRate}
              className="px-2 py-1 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold shrink-0 transition"
              title="Cambiar velocidad"
            >
              {playbackRate}x
            </button>
          )}
          {chapters.length > 1 && onPlayChapter && (
            <button
              type="button"
              onClick={() => setEpisodesDrawerOpen(true)}
              className="px-2 py-1.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition"
              title="Episodios"
            >
              <ListVideo className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Episodios</span>
            </button>
          )}
          {nextChapter && onPlayChapter && (
            <button
              type="button"
              onClick={() => onPlayChapter(nextChapter)}
              className="px-2.5 py-1.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition"
              title="Siguiente episodio"
            >
              <span>Sig. Ep.</span>
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleReportProblem}
            className="p-2 rounded-full hover:bg-white/10 text-zinc-300 hover:text-rose-400 active:scale-95 transition shrink-0"
            title="Reportar problema"
            aria-label="Reportar problema"
          >
            <Flag className="w-5 h-5" />
          </button>
        </div>
      )}

      {!isLocked && !isMinimized && showControls && !activeAdCut && !source.isEmbed && skipIntroButton && currentTime < 150 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            skipSeconds(85);
          }}
          className="absolute bottom-28 right-4 z-20 px-3.5 py-2 rounded-md bg-white/95 hover:bg-white text-black text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg transition"
        >
          <FastForward className="w-3.5 h-3.5" />
          Saltar Intro (+85s)
        </button>
      )}

      {/* Panel inferior: Barra de progreso + UNA SOLA FILA con los 5 controles exactos */}
      {isMinimized && (
        <div
          onClick={() => {
            if (!didDragRef.current) onMaximize?.();
          }}
          className="absolute inset-0 z-30 flex flex-col justify-between p-1.5 bg-gradient-to-t from-black/75 via-transparent to-black/50 cursor-pointer"
        >
          <div className="flex justify-end">
            <button
              type="button"
              aria-label="Cerrar mini reproductor"
              onClick={(e) => {
                e.stopPropagation();
                handleClose();
              }}
              className="w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-rose-600 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[10px] font-medium text-white/90 truncate px-1">
            {formattedTitle}
          </p>
        </div>
      )}

      {!isLocked && !isMinimized && showControls && !activeAdCut && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-0 inset-x-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] px-4 space-y-3"
        >
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-mono text-zinc-300 w-12 text-right">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onInput={handleSeek}
              onChange={handleSeek}
              style={{
                background: `linear-gradient(to right, var(--ka-accent, #e11d48) ${progressPercent}%, rgba(255,255,255,0.22) ${progressPercent}%)`,
              }}
              className="flex-1 h-1.5 rounded-lg appearance-none cursor-pointer accent-white"
            />
            <button
              type="button"
              onClick={() => setShowRemainingTime((prev) => !prev)}
              className="text-[11px] font-mono text-zinc-300 w-14 text-left shrink-0"
              title="Alternar tiempo restante"
            >
              {showRemainingTime && duration > 0
                ? `-${formatTime(Math.max(0, duration - currentTime))}`
                : formatTime(duration)}
            </button>
          </div>

          {/* Única fila de 5 controles */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div aria-hidden="true" />

            <div className="flex items-center justify-center gap-3 sm:gap-5">
              {/* 1. Retroceder 10s (izquierda) */}
              <button
                type="button"
                onClick={() => skipSeconds(-10)}
                className="p-2 rounded-full hover:bg-white/10 text-white active:scale-90 transition flex items-center gap-0.5"
                title="Retroceder 10s"
                aria-label="Retroceder 10 segundos"
              >
                <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6" />
                <span className="text-[11px] font-bold">10</span>
              </button>

              {/* 2. Pausa / Play grande al centro */}
              <button
                type="button"
                onClick={togglePlay}
                className="p-3 sm:p-3.5 rounded-full bg-white text-black hover:bg-zinc-200 active:scale-90 transition shadow-lg"
                title={isPlaying ? 'Pausar' : 'Reproducir'}
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
              >
                {isPlaying ? (
                  <Pause className="w-6 h-6 sm:w-7 sm:h-7 fill-current" />
                ) : (
                  <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-current ml-0.5" />
                )}
              </button>

              {/* 3. Adelantar 10s (derecha) */}
              <button
                type="button"
                onClick={() => skipSeconds(10)}
                className="p-2 rounded-full hover:bg-white/10 text-white active:scale-90 transition flex items-center gap-0.5"
                title="Adelantar 10s"
                aria-label="Adelantar 10 segundos"
              >
                <span className="text-[11px] font-bold">10</span>
                <RotateCw className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-1 sm:gap-2">
              {/* 4. Pantalla Horizontal / Pantalla completa */}
              <button
                type="button"
                onClick={toggleFullscreenLandscape}
                className="p-2 rounded-full hover:bg-white/10 text-white active:scale-90 transition"
                title={isLandscapeFill ? 'Volver a vertical' : 'Pantalla horizontal completa'}
                aria-label={isLandscapeFill ? 'Salir de pantalla horizontal' : 'Pantalla horizontal completa'}
              >
                {isLandscapeFill ? (
                  <Minimize className="w-5 h-5" />
                ) : (
                  <Maximize className="w-5 h-5" />
                )}
              </button>

              {/* 5. Candado */}
              <button
                type="button"
                onClick={() => {
                  setIsLocked(true);
                  triggerToast('Pantalla bloqueada');
                }}
                className="p-2 rounded-full hover:bg-white/10 text-white active:scale-90 transition"
                title="Bloquear pantalla"
                aria-label="Bloquear pantalla"
              >
                <Unlock className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {episodesDrawerOpen && (
        <div
          onClick={() => setEpisodesDrawerOpen(false)}
          className="absolute inset-0 z-40 bg-black/80 flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs h-full bg-[#141414] border-l border-white/10 flex flex-col"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <span className="text-sm font-bold text-white">
                Episodios ({chapters.length})
              </span>
              <button
                type="button"
                onClick={() => setEpisodesDrawerOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {chapters.map((cap, idx) => {
                const isCurrent = String(cap.id) === String(chapter.id);
                return (
                  <button
                    key={cap.id || idx}
                    type="button"
                    onClick={() => {
                      setEpisodesDrawerOpen(false);
                      if (!isCurrent) onPlayChapter?.(cap);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs transition ${
                      isCurrent
                        ? 'bg-rose-600/20 border-rose-500/50 text-white font-bold'
                        : 'bg-[#0A0A0A] border-white/5 text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    {formatChapterDisplayTitle(cap, title?.titulo || '', idx + 1)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {adCutOverlay}
    </div>
  );
}
