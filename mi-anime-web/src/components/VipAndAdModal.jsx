import { useEffect, useState } from "react";
import { Heart, X } from "lucide-react";
import { supabase } from "../lib/supabase";

let cachedQrUrl = null;

export function SupportJoxModal({ open, onClose }) {
  const [showQr, setShowQr] = useState(true);
  const [qrUrl, setQrUrl] = useState(() => cachedQrUrl || "./yape-qr.png");

  useEffect(() => {
    if (!open) return;
    setShowQr(true);
    if (cachedQrUrl) {
      setQrUrl(cachedQrUrl);
      return;
    }
    supabase
      .from("configuracion_app")
      .select("yape_qr_url")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!error && data?.yape_qr_url) {
          cachedQrUrl = data.yape_qr_url;
          setQrUrl(data.yape_qr_url);
        }
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 overflow-y-auto overscroll-contain"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#161616] border border-purple-500/35 rounded-3xl p-5 sm:p-6 space-y-5 shadow-2xl relative my-auto text-center"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-2 pt-1">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-600/30 to-amber-500/30 border border-amber-400/40 text-amber-300 flex items-center justify-center mx-auto">
            <Heart className="w-6 h-6 fill-amber-400 text-amber-400" />
          </div>
          <h3 className="text-xl font-bold text-white">Apoya a Jox-max</h3>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Tu apoyo voluntario ayuda a mantener activos los servidores, subir nuevos animes en HD y seguir mejorando la app cada día. ¡Gracias por ser parte de la comunidad KronoAnime!
          </p>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-purple-950/50 via-[#121212] to-amber-950/25 border border-white/10 p-5 space-y-3 flex flex-col items-center">
          {showQr && (
            <div className="bg-white rounded-2xl p-3 flex items-center justify-center mx-auto w-fit shadow-lg">
              <img
                src={qrUrl}
                alt="QR Yape / Plin"
                loading="lazy"
                decoding="async"
                onError={() => setShowQr(false)}
                className="w-48 h-48 object-contain"
              />
            </div>
          )}
          <p className="text-xs font-semibold text-amber-300">
            Escanea con Yape / Plin - Apoyo voluntario
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-600 to-amber-500 hover:from-purple-500 hover:to-amber-400 text-white text-xs font-extrabold transition shadow-lg"
        >
          Gracias, cerrar
        </button>
      </div>
    </div>
  );
}
