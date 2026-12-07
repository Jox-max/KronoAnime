import { useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronRight,
  Clock,
  Edit3,
  Heart,
  Inbox,
  LogIn,
  LogOut,
  Shield,
  Sliders,
} from 'lucide-react';
import {
  ANIME_AVATARS,
  computeWatchedHours,
  getUserDynamicBadges,
  loadProfilePrefs,
  saveProfilePrefs,
} from '../lib/userProfilePrefs';

export default function MoreView({
  user,
  userRole,
  isAdmin = false,
  isGuest,
  watchedChapters = {},
  chapterProgress = {},
  catalogCount,
  watchlistCount,
  onOpenAuth,
  onOpenWatchlist,
  onOpenSettings,
  onOpenSupportJox,
  onOpenSupport,
  onOpenAdmin,
  onSyncProfilePrefs,
  onSignOut,
}) {
  const [profilePrefs, setProfilePrefs] = useState(() => loadProfilePrefs());
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(profilePrefs.nickname);
  const [draftAvatarUrl, setDraftAvatarUrl] = useState(profilePrefs.avatarUrl || '');
  const [avatarImgError, setAvatarImgError] = useState(false);

  const selectedAvatar =
    ANIME_AVATARS.find((a) => a.id === profilePrefs.avatarId) || ANIME_AVATARS[0];

  const watchedHours = computeWatchedHours(watchedChapters, chapterProgress);
  const dynamicBadges = getUserDynamicBadges(watchedHours, isAdmin);

  const handleSaveProfile = () => {
    setAvatarImgError(false);
    const updated = saveProfilePrefs({
      ...profilePrefs,
      nickname: draftName,
      avatarUrl: draftAvatarUrl,
    });
    setProfilePrefs(updated);
    onSyncProfilePrefs?.(updated);
    setEditing(false);
  };

  const handleSelectAvatar = (avatarId) => {
    setAvatarImgError(false);
    setDraftAvatarUrl('');
    const updated = saveProfilePrefs({
      ...profilePrefs,
      avatarId,
      avatarUrl: '',
    });
    setProfilePrefs(updated);
    onSyncProfilePrefs?.(updated);
  };

  const displayName =
    profilePrefs.nickname ||
    (user?.email ? user.email.split('@')[0] : isGuest ? 'Otaku Invitado' : 'Sin sesión');

  return (
    <div className="space-y-5 pb-28 max-w-2xl mx-auto">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-base font-bold text-white tracking-tight">Perfiles y Más</h2>
        <span className="text-[11px] font-medium text-zinc-400">
          {userRole === 'admin' ? 'Administrador' : user ? 'Miembro' : 'Invitado'}
        </span>
      </div>

      {/* Perfil centrado estilo Netflix Profiles & More */}
      <div className="bg-[#161616] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-col items-center text-center gap-2.5">
          {profilePrefs.avatarUrl && !avatarImgError ? (
            <img
              src={profilePrefs.avatarUrl}
              alt={displayName}
              onError={() => setAvatarImgError(true)}
              className="w-16 h-16 rounded-lg object-cover border border-white/20"
            />
          ) : (
            <div
              className={`w-16 h-16 rounded-lg bg-gradient-to-br ${selectedAvatar.gradient} flex items-center justify-center text-3xl border border-white/20`}
            >
              {selectedAvatar.emoji}
            </div>
          )}

          <div className="space-y-1">
            <p className="text-base font-bold text-white">{displayName}</p>
            {user?.email && <p className="text-[11px] text-zinc-400">{user.email}</p>}
            {dynamicBadges.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                {dynamicBadges.map((b) => (
                  <span
                    key={b.id}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${b.className}`}
                  >
                    <span>{b.emoji}</span>
                    {b.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setDraftName(profilePrefs.nickname);
              setDraftAvatarUrl(profilePrefs.avatarUrl || '');
              setEditing((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-transparent hover:bg-white/5 border border-white/15 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Administrar perfil
          </button>
        </div>

        {/* Selector desplegable de Avatar y Apodo */}
        {editing && (
          <div className="pt-3 border-t border-white/10 space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400 block">Tu apodo en KronoAnime</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Ej. Kirito, Gojo, Shadow..."
                  className="flex-1 px-3 py-2 rounded-md bg-[#0A0A0A] border border-white/15 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/40"
                />
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  className="px-3.5 py-2 rounded-md bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white flex items-center gap-1 shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  Guardar
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400 block">
                URL de avatar personalizada (opcional)
              </label>
              <input
                type="url"
                value={draftAvatarUrl}
                onChange={(e) => setDraftAvatarUrl(e.target.value)}
                placeholder="https://... (deja vacío para usar avatar anime)"
                className="w-full px-3 py-2 rounded-md bg-[#0A0A0A] border border-white/15 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/40"
              />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs text-zinc-400">O elige un avatar de anime</p>
              <div className="grid grid-cols-4 gap-2">
                {ANIME_AVATARS.map((av) => {
                  const selected = av.id === profilePrefs.avatarId;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => handleSelectAvatar(av.id)}
                      className={`p-2 rounded-lg border flex flex-col items-center gap-1 transition-colors ${
                        selected
                          ? 'border-white bg-white/10'
                          : 'border-white/10 bg-[#0A0A0A] opacity-75 hover:opacity-100'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-md bg-gradient-to-br ${av.gradient} flex items-center justify-center text-lg`}
                      >
                        {av.emoji}
                      </span>
                      <span className="text-[10px] text-zinc-300 truncate max-w-full">
                        {av.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Estadísticas rápidas */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-[#161616] border border-white/10 rounded-lg p-3">
          <p className="text-[11px] text-zinc-400">Títulos</p>
          <p className="text-lg font-bold text-white mt-0.5">{catalogCount}</p>
        </div>
        <div className="bg-[#161616] border border-white/10 rounded-lg p-3">
          <p className="text-[11px] text-zinc-400">En Mi Lista</p>
          <p className="text-lg font-bold text-white mt-0.5">{watchlistCount}</p>
        </div>
        <div className="bg-[#161616] border border-white/10 rounded-lg p-3">
          <p className="text-[11px] text-zinc-400 flex items-center gap-1">
            <Clock className="w-3 h-3 text-rose-400" />
            Horas vistas
          </p>
          <p className="text-lg font-bold text-white mt-0.5">{watchedHours}h</p>
        </div>
      </div>

      {/* Lista de opciones estilo Netflix */}
      <div className="space-y-2">
        {onOpenWatchlist && (
          <button
            type="button"
            onClick={onOpenWatchlist}
            className="w-full bg-[#161616] hover:bg-white/5 border border-white/10 rounded-lg px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Bookmark className="w-4 h-4 text-zinc-300 shrink-0" />
              <span className="text-sm font-medium text-white truncate">Mi Lista</span>
            </span>
            <span className="flex items-center gap-1.5 text-xs text-zinc-400 shrink-0">
              {watchlistCount}
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        )}

        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full bg-[#161616] hover:bg-white/5 border border-white/10 rounded-lg px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Sliders className="w-4 h-4 text-zinc-300 shrink-0" />
              <span className="text-sm font-medium text-white truncate">
                Ajustes de la App
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        )}

        {onOpenSupportJox && (
          <button
            type="button"
            onClick={onOpenSupportJox}
            className="w-full bg-[#161616] hover:bg-white/5 border border-white/10 rounded-lg px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Heart className="w-4 h-4 text-rose-400 fill-rose-400 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-white truncate">
                  Apoya a Jox-max
                </span>
                <span className="block text-[11px] text-zinc-400 truncate">
                  Ayuda a mantener servidores y nuevos estrenos HD
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        )}

        {isAdmin === true && onOpenAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="w-full bg-[#161616] hover:bg-white/5 border border-rose-500/40 rounded-lg px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Shield className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-white truncate">
                  Panel de Administración
                </span>
                <span className="block text-[11px] text-zinc-400 truncate">
                  Catálogo, capítulos, usuarios y configuración
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-rose-400 shrink-0" />
          </button>
        )}

        {onOpenSupport && (
          <button
            type="button"
            onClick={onOpenSupport}
            className="w-full bg-[#161616] hover:bg-white/5 border border-white/10 rounded-lg px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Inbox className="w-4 h-4 text-zinc-300 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-white truncate">
                  Ayuda · Pedir Anime / Reportar
                </span>
                <span className="block text-[11px] text-zinc-400 truncate">
                  Envía pedidos o reportes al Administrador
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        )}
      </div>

      {/* Cerrar / Iniciar sesión centrado estilo Netflix */}
      <div className="pt-2 flex justify-center">
        {user ? (
          <button
            type="button"
            onClick={onSignOut}
            className="px-6 py-2.5 text-sm font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Cerrar sesión
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-6 py-2.5 rounded-md bg-rose-600 hover:bg-rose-500 text-sm font-bold text-white inline-flex items-center gap-2 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            Iniciar sesión
          </button>
        )}
      </div>

      <p className="text-center text-[11px] text-zinc-600 pt-2">
        KronoAnime · Versión 2.0.0
      </p>
    </div>
  );
}
