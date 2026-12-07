import { useEffect, useState } from 'react';
import { CheckCircle2, ImagePlus, Inbox, Send, Trash2, X } from 'lucide-react';
import {
  getTicketCooldownRemainingSec,
  submitSupportTicket,
  TICKET_CATEGORIES,
  uploadSupportImage,
} from '../lib/supportInbox';

export default function SupportInboxModal({
  open,
  initialCategory = '',
  initialTitle = '',
  initialEpisode = '',
  user,
  onClose,
}) {
  const [categoria, setCategoria] = useState(initialCategory || TICKET_CATEGORIES[0]);
  const [titulo, setTitulo] = useState(initialTitle || '');
  const [episodio, setEpisodio] = useState(initialEpisode || '');
  const [nota, setNota] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (!open) return;
    setCategoria(initialCategory || TICKET_CATEGORIES[0]);
    setTitulo(initialTitle || '');
    setEpisodio(initialEpisode || '');
    setNota('');
    setImageFile(null);
    setImagePreview('');
    setErrorMsg('');
    setSuccessMsg('');
    setCooldownSec(getTicketCooldownRemainingSec());
  }, [open, initialCategory, initialTitle, initialEpisode]);

  useEffect(() => {
    if (cooldownSec <= 0) return undefined;
    const timer = setTimeout(() => {
      setCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownSec]);

  if (!open) return null;

  function handleImageSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!String(file.type || '').startsWith('image/')) {
      setErrorMsg('Selecciona un archivo de imagen válido.');
      return;
    }
    setErrorMsg('');
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => setImagePreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanTitle = titulo.trim();
    if (!cleanTitle) {
      setErrorMsg('Escribe el título o asunto de tu solicitud.');
      return;
    }

    setBusy(true);
    try {
      const uploadedUrl = imageFile ? await uploadSupportImage(imageFile) : '';
      await submitSupportTicket({
        userId: user?.id || null,
        userEmail: user?.email || 'Invitado',
        categoria,
        titulo: cleanTitle,
        episodio: categoria === 'Reportar fallo o enlace caído' ? episodio.trim() : '',
        nota: nota.trim(),
        imagenUrl: uploadedUrl,
      });
      setSuccessMsg('¡Enviado al buzón del administrador! Gracias por tu aporte.');
      setCooldownSec(60);
      setNota('');
      setImageFile(null);
      setImagePreview('');
      if (!initialTitle) setTitulo('');
      if (!initialEpisode) setEpisodio('');
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo enviar tu solicitud.');
      setCooldownSec(getTicketCooldownRemainingSec());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 overflow-y-auto overscroll-contain"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#161616] border border-white/15 rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl relative my-auto"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar buzón"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 pr-8">
          <div className="w-10 h-10 rounded-2xl bg-rose-600/20 border border-rose-500/35 text-rose-400 flex items-center justify-center shrink-0">
            <Inbox className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Pedir Anime / Reportar Problema</h3>
            <p className="text-[11px] text-zinc-400">
              Tu mensaje llega directo al Buzón de Usuarios del Admin
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Categoría</label>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-rose-500"
            >
              {TICKET_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              {categoria === 'Pedir Anime o Película'
                ? 'Nombre del anime o película'
                : categoria === 'Reportar fallo o enlace caído'
                ? 'Anime afectado'
                : 'Título de la mejora'}
            </label>
            <input
              type="text"
              maxLength={120}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder={
                categoria === 'Pedir Anime o Película'
                  ? 'Ej. Solo Leveling, Dandadan...'
                  : categoria === 'Reportar fallo o enlace caído'
                  ? 'Ej. Shingeki no Kyojin'
                  : 'Ej. Modo descarga offline, filtros...'
              }
              className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
              required
            />
          </div>

          {categoria === 'Reportar fallo o enlace caído' && (
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Episodio (opcional)</label>
              <input
                type="text"
                maxLength={60}
                value={episodio}
                onChange={(e) => setEpisodio(e.target.value)}
                placeholder="Ej. Episodio 3"
                className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-zinc-400 mb-1">Nota o detalle (opcional)</label>
            <textarea
              rows={3}
              maxLength={320}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Cuéntanos más detalles (idioma, temporada, error exacto...)"
              className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Adjuntar captura o imagen (opcional)
            </label>
            {imagePreview ? (
              <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#0A0A0A] p-2 flex items-center gap-3">
                <img
                  src={imagePreview}
                  alt="Vista previa adjunto"
                  className="w-16 h-16 rounded-xl object-cover shrink-0 border border-white/10"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-white truncate">
                    {imageFile?.name || 'Imagen adjunta'}
                  </p>
                  <p className="text-[10px] text-zinc-400">Lista para enviar con tu solicitud</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImageFile(null);
                    setImagePreview('');
                  }}
                  aria-label="Quitar imagen"
                  className="p-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 text-rose-300 transition shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="w-full py-2.5 px-3.5 rounded-xl bg-[#0A0A0A] hover:bg-white/5 border border-dashed border-white/20 text-xs text-zinc-300 flex items-center justify-center gap-2 cursor-pointer transition">
                <ImagePlus className="w-4 h-4 text-rose-400" />
                <span>Subir captura de pantalla o portada</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageSelect}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy || cooldownSec > 0}
            className="w-full py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <Send className="w-3.5 h-3.5" />
            {busy
              ? 'Enviando...'
              : cooldownSec > 0
              ? `Espera ${cooldownSec}s para enviar otro`
              : 'Enviar solicitud'}
          </button>
        </form>
      </div>
    </div>
  );
}
