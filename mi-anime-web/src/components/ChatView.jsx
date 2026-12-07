import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Heart, MessageCircle, Send, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { loadProfilePrefs } from '../lib/userProfilePrefs';

const ANTI_SPAM_MS = 2000;

const AVATAR_GRADIENTS = [
  'from-rose-600 to-amber-500',
  'from-sky-500 to-indigo-600',
  'from-violet-600 to-fuchsia-500',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-pink-600 to-rose-500',
];

function getGradientForName(name) {
  const s = String(name || 'K');
  let hash = 0;
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

function getInitial(name) {
  const clean = String(name || 'O').trim();
  return clean ? clean.charAt(0).toUpperCase() : 'O';
}

function formatChatTime(isoString) {
  try {
    const d = isoString ? new Date(isoString) : new Date();
    return d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export default function ChatView({
  roomId = 'global',
  title = 'Chat en Vivo',
  subtitle = 'Comparte tus opiniones en tiempo real',
  user,
  compact = false,
  episodeId = null,
  onRequireAuth,
}) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [isMutedUser, setIsMutedUser] = useState(false);
  const [sendError, setSendError] = useState('');
  const [likesCount, setLikesCount] = useState(0);
  const [likedByMe, setLikedByMe] = useState(false);

  const lastSentAtRef = useRef(0);
  const listEndRef = useRef(null);

  const profilePrefs = useMemo(() => loadProfilePrefs(), []);
  const myName =
    profilePrefs.nickname ||
    user?.user_metadata?.username ||
    (user?.email ? user.email.split('@')[0] : 'Invitado');

  const upsertMessage = useCallback((incoming) => {
    if (!incoming || !incoming.mensaje) return;
    setMessages((prev) => {
      const idStr = incoming.id ? String(incoming.id) : '';
      if (idStr && prev.some((m) => String(m.id) === idStr)) {
        return prev;
      }
      const next = [...prev, incoming].slice(-50);
      return next;
    });
  }, []);

  const removeMessage = useCallback((deletedId) => {
    if (!deletedId) return;
    const strId = String(deletedId);
    setMessages((prev) => prev.filter((m) => String(m.id) !== strId));
  }, []);

  // Reacciones rápidas opcionales por episodio
  useEffect(() => {
    if (!episodeId) return;
    const likeKey = `kronoanime_ep_like_${episodeId}`;
    const countKey = `kronoanime_ep_likes_count_${episodeId}`;
    try {
      setLikedByMe(localStorage.getItem(likeKey) === '1');
      setLikesCount(Number.parseInt(localStorage.getItem(countKey) || '0', 10) || 0);
    } catch {}

    supabase
      .from('episodio_reacciones')
      .select('likes')
      .eq('capitulo_id', String(episodeId))
      .maybeSingle()
      .then(({ data, error }) => {
        if (!error && data) {
          setLikesCount((prev) => Math.max(prev, Number(data.likes) || 0));
        }
      })
      .catch(() => {});
  }, [episodeId]);

  // Verificar estado de silencio / bloqueo en tiempo real
  useEffect(() => {
    if (!user?.id) {
      setIsMutedUser(false);
      return undefined;
    }
    let active = true;

    supabase
      .from('chat_bloqueados')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active || error) return;
        setIsMutedUser(Boolean(data?.user_id));
      })
      .catch(() => {});

    const muteChannel = supabase
      .channel(`chat-mute-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_bloqueados',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (!active) return;
          if (payload.eventType === 'DELETE') {
            setIsMutedUser(false);
          } else {
            setIsMutedUser(true);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(muteChannel);
    };
  }, [user?.id]);

  // Carga inicial (últimos 50) + Suscripción Realtime INSERT y DELETE sin duplicados
  useEffect(() => {
    let active = true;
    setLoading(true);

    supabase
      .from('chat_mensajes')
      .select('id, room_id, user_id, autor_nombre, es_vip, mensaje, created_at')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data, error }) => {
        if (!active) return;
        setLoading(false);
        if (!error && Array.isArray(data)) {
          setMessages([...data].reverse());
          setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: 'auto' }), 40);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const channel = supabase
      .channel(`realtime-chat-${roomId}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_mensajes',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          if (active && payload.new) {
            upsertMessage(payload.new);
            setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'chat_mensajes',
        },
        (payload) => {
          if (active && payload.old?.id) {
            removeMessage(payload.old.id);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [roomId, upsertMessage, removeMessage]);

  useEffect(() => {
    if (cooldownLeft <= 0) return undefined;
    const timer = setTimeout(() => {
      setCooldownLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownLeft]);

  async function handleToggleEpisodeLike() {
    if (!episodeId) return;
    const nextLiked = !likedByMe;
    const nextCount = Math.max(0, likesCount + (nextLiked ? 1 : -1));
    setLikedByMe(nextLiked);
    setLikesCount(nextCount);
    try {
      localStorage.setItem(`kronoanime_ep_like_${episodeId}`, nextLiked ? '1' : '0');
      localStorage.setItem(`kronoanime_ep_likes_count_${episodeId}`, String(nextCount));
    } catch {}

    try {
      const { data } = await supabase
        .from('episodio_reacciones')
        .select('id, likes')
        .eq('capitulo_id', String(episodeId))
        .maybeSingle();
      if (data?.id) {
        await supabase
          .from('episodio_reacciones')
          .update({ likes: nextCount, updated_at: new Date().toISOString() })
          .eq('id', data.id);
      } else {
        await supabase
          .from('episodio_reacciones')
          .insert({ capitulo_id: String(episodeId), likes: nextCount });
      }
    } catch {}
  }

  async function handleSend(e) {
    e.preventDefault();
    const cleanText = draft.trim();
    if (!cleanText || sending || isMutedUser) return;

    if (!user) {
      onRequireAuth?.();
      return;
    }

    const now = Date.now();
    if (now - lastSentAtRef.current < ANTI_SPAM_MS) {
      setCooldownLeft(Math.ceil((ANTI_SPAM_MS - (now - lastSentAtRef.current)) / 1000));
      return;
    }

    lastSentAtRef.current = now;
    setCooldownLeft(2);
    setSending(true);
    setSendError('');
    setDraft('');

    const messageId = generateUuid();
    const optimisticRow = {
      id: messageId,
      room_id: roomId,
      user_id: user.id,
      autor_nombre: myName,
      es_vip: false,
      mensaje: cleanText.slice(0, 300),
      created_at: new Date(now).toISOString(),
    };

    upsertMessage(optimisticRow);
    setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);

    try {
      const { error } = await supabase.from('chat_mensajes').insert({
        id: messageId,
        room_id: roomId,
        user_id: user.id,
        autor_nombre: optimisticRow.autor_nombre,
        es_vip: optimisticRow.es_vip,
        mensaje: optimisticRow.mensaje,
      });
      if (error) {
        removeMessage(messageId);
        if (error.code === '42501') {
          setIsMutedUser(true);
          setSendError('No tienes permiso para enviar mensajes en este momento.');
        } else {
          setSendError(error.message || 'No se pudo enviar el mensaje.');
        }
      }
    } catch {
      removeMessage(messageId);
      setSendError('Error de red al enviar el mensaje.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className={`bg-[#141414] border border-white/10 overflow-hidden flex flex-col ${
        compact
          ? 'h-80 rounded-2xl'
          : 'h-[calc(100dvh-135px)] max-w-2xl mx-auto rounded-3xl shadow-2xl'
      }`}
    >
      {/* Cabecera fija */}
      <div className="shrink-0 px-4 py-3 bg-[#161616] border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-rose-600/20 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
            <MessageCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">{title}</h3>
            {subtitle && <p className="text-[11px] text-zinc-400 truncate">{subtitle}</p>}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {episodeId && (
            <button
              type="button"
              onClick={handleToggleEpisodeLike}
              className={`px-2.5 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1 transition ${
                likedByMe
                  ? 'bg-rose-600/25 border-rose-500/50 text-rose-300'
                  : 'bg-[#0A0A0A] border-white/10 text-zinc-300 hover:text-white'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${likedByMe ? 'fill-current text-rose-400' : ''}`} />
              <span>{likesCount}</span>
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            En vivo
          </span>
        </div>
      </div>

      {/* Lista de mensajes */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 overscroll-contain bg-[#0D0D0D]">
        {loading ? (
          <div className="h-full flex items-center justify-center text-xs text-zinc-500">
            Cargando mensajes en tiempo real...
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center text-xs text-zinc-500 gap-1.5 py-6">
            <Sparkles className="w-5 h-5 text-zinc-600" />
            <p>No hay mensajes recientes. ¡Inicia la conversación!</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = user?.id && String(m.user_id) === String(user.id);
            const author = m.autor_nombre || 'Otaku';
            const grad = getGradientForName(author);
            return (
              <div
                key={m.id}
                className={`flex items-start gap-2.5 rounded-2xl p-2.5 border ${
                  isMine
                    ? 'bg-rose-950/20 border-rose-500/20'
                    : 'bg-[#161616] border-white/5'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-full bg-gradient-to-br ${grad} flex items-center justify-center text-xs font-black text-white shrink-0 border border-white/15 shadow-sm`}
                >
                  {getInitial(author)}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-white truncate">{author}</span>
                    </div>
                    <span className="text-[10px] text-zinc-500 shrink-0">
                      {formatChatTime(m.created_at)}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-200 mt-0.5 break-words leading-relaxed">
                    {m.mensaje}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Barra fija inferior para escribir */}
      <div className="shrink-0 p-3 bg-[#161616] border-t border-white/10 space-y-2">
        {sendError && (
          <p className="text-[11px] text-rose-400 px-1">{sendError}</p>
        )}
        {isMutedUser ? (
          <div className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium">
            <Ban className="w-4 h-4 shrink-0" />
            Has sido silenciado por moderación del chat.
          </div>
        ) : (
          <form onSubmit={handleSend} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={300}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                user
                  ? cooldownLeft > 0
                    ? `Espera ${cooldownLeft}s (anti-spam)...`
                    : 'Escribe un mensaje en el chat...'
                  : 'Inicia sesión para escribir...'
              }
              className="flex-1 bg-[#0A0A0A] border border-white/10 rounded-2xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500/60"
            />
            <button
              type="submit"
              disabled={sending || (Boolean(user) && !draft.trim())}
              className="px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Enviar</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
