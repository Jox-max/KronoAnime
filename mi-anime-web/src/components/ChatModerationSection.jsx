import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, MessageSquare, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

function formatTime(isoString) {
  try {
    return new Date(isoString).toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function ChatModerationSection({ onNotice }) {
  const [messages, setMessages] = useState([]);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const loadModerationData = useCallback(async () => {
    setLoading(true);
    try {
      const [msgRes, blockRes] = await Promise.all([
        supabase
          .from('chat_mensajes')
          .select('id, room_id, user_id, autor_nombre, es_vip, mensaje, created_at')
          .order('created_at', { ascending: false })
          .limit(80),
        supabase
          .from('chat_bloqueados')
          .select('user_id, usuario_nombre, motivo, created_at')
          .order('created_at', { ascending: false }),
      ]);
      if (!msgRes.error && Array.isArray(msgRes.data)) {
        setMessages(msgRes.data);
      }
      if (!blockRes.error && Array.isArray(blockRes.data)) {
        setBlockedUsers(blockRes.data);
      }
    } catch {
      onNotice?.('error', 'No se pudo cargar la moderación del chat.');
    } finally {
      setLoading(false);
    }
  }, [onNotice]);

  useEffect(() => {
    loadModerationData();

    const ch = supabase
      .channel(`admin-chat-mod-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_mensajes' },
        (payload) => {
          if (!payload.new) return;
          setMessages((prev) => {
            if (prev.some((m) => String(m.id) === String(payload.new.id))) return prev;
            return [payload.new, ...prev].slice(0, 80);
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'chat_mensajes' },
        (payload) => {
          if (!payload.old?.id) return;
          setMessages((prev) => prev.filter((m) => String(m.id) !== String(payload.old.id)));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_bloqueados' },
        () => {
          loadModerationData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadModerationData]);

  async function handleDeleteMessage(msgId) {
    setBusyId(msgId);
    try {
      const { error } = await supabase.from('chat_mensajes').delete().eq('id', msgId);
      if (error) throw error;
      setMessages((prev) => prev.filter((m) => String(m.id) !== String(msgId)));
      onNotice?.('success', 'Mensaje eliminado.');
    } catch (err) {
      onNotice?.('error', err?.message || 'Error al eliminar el mensaje.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleClearAllChat() {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 4500);
      return;
    }
    setBusyId('clear-all');
    try {
      const { error } = await supabase
        .from('chat_mensajes')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
      if (error) throw error;
      setMessages([]);
      setConfirmClear(false);
      onNotice?.('success', 'Chat en vivo vaciado por completo.');
    } catch (err) {
      onNotice?.('error', err?.message || 'No se pudo vaciar el chat.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleMuteUser(msg) {
    if (!msg?.user_id) return;
    setBusyId(`mute-${msg.user_id}`);
    try {
      const { error } = await supabase.from('chat_bloqueados').upsert({
        user_id: msg.user_id,
        usuario_nombre: msg.autor_nombre || 'Usuario',
        motivo: 'Spam / Conducta inapropiada',
      });
      if (error) throw error;
      await loadModerationData();
      onNotice?.('success', `${msg.autor_nombre || 'Usuario'} silenciado del chat.`);
    } catch (err) {
      onNotice?.('error', err?.message || 'No se pudo silenciar al usuario.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnmuteUser(userId) {
    setBusyId(`unmute-${userId}`);
    try {
      const { error } = await supabase.from('chat_bloqueados').delete().eq('user_id', userId);
      if (error) throw error;
      setBlockedUsers((prev) => prev.filter((b) => String(b.user_id) !== String(userId)));
      onNotice?.('success', 'Usuario desbloqueado en el chat.');
    } catch (err) {
      onNotice?.('error', err?.message || 'No se pudo desbloquear al usuario.');
    } finally {
      setBusyId(null);
    }
  }

  const blockedSet = new Set(blockedUsers.map((b) => String(b.user_id)));

  return (
    <div className="space-y-4">
      <div className="bg-[#161616] border border-white/10 rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-rose-600/20 border border-rose-500/30 text-rose-400 flex items-center justify-center">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Moderación de Chat en Vivo</h3>
            <p className="text-[11px] text-zinc-400">
              {messages.length} mensajes recientes · {blockedUsers.length} silenciados
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadModerationData}
            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
          <button
            type="button"
            disabled={busyId === 'clear-all' || messages.length === 0}
            onClick={handleClearAllChat}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition disabled:opacity-40 flex items-center gap-1.5 ${
              confirmClear
                ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                : 'bg-rose-600/15 hover:bg-rose-600/30 border-rose-500/40 text-rose-300'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {confirmClear ? 'Confirmar vaciado' : 'Vaciar chat'}
          </button>
        </div>
      </div>

      {blockedUsers.length > 0 && (
        <div className="bg-[#161616] border border-amber-500/25 rounded-3xl p-4 space-y-2.5">
          <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            Usuarios silenciados ({blockedUsers.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {blockedUsers.map((b) => (
              <div
                key={b.user_id}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0A0A0A] border border-white/10 text-xs"
              >
                <span className="text-white font-medium">
                  {b.usuario_nombre || String(b.user_id).slice(0, 8)}
                </span>
                <button
                  type="button"
                  disabled={busyId === `unmute-${b.user_id}`}
                  onClick={() => handleUnmuteUser(b.user_id)}
                  className="text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Desbloquear
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        {loading && messages.length === 0 ? (
          <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-xs text-zinc-400">
            Cargando mensajes en tiempo real...
          </div>
        ) : messages.length === 0 ? (
          <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-xs text-zinc-500">
            El chat está vacío en este momento.
          </div>
        ) : (
          messages.map((m) => {
            const isBlocked = m.user_id && blockedSet.has(String(m.user_id));
            return (
              <div
                key={m.id}
                className="bg-[#161616] border border-white/10 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-white">{m.autor_nombre || 'Otaku'}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-white/5 text-[10px] text-zinc-400">
                      {m.room_id || 'global'}
                    </span>
                    <span className="text-[10px] text-zinc-500">{formatTime(m.created_at)}</span>
                  </div>
                  <p className="text-xs text-zinc-300 mt-1 break-words">{m.mensaje}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {m.user_id && !isBlocked && (
                    <button
                      type="button"
                      disabled={busyId === `mute-${m.user_id}`}
                      onClick={() => handleMuteUser(m)}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold flex items-center gap-1 transition"
                      title="Silenciar usuario"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Silenciar
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => handleDeleteMessage(m.id)}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/35 text-rose-300 text-xs font-semibold flex items-center gap-1 transition"
                    title="Eliminar mensaje"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Borrar
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
