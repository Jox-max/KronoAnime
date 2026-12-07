import { supabase } from './supabase';

const BUZON_LOCAL_KEY = 'kronoanime_buzon_tickets_v1';
const LAST_TICKET_AT_KEY = 'kronoanime_last_ticket_at_v1';
export const TICKET_COOLDOWN_MS = 60000;

export const TICKET_CATEGORIES = [
  'Pedir Anime o Película',
  'Reportar fallo o enlace caído',
  'Sugerir mejora para la app',
];

export function getTicketCooldownRemainingSec() {
  try {
    const last = Number(localStorage.getItem(LAST_TICKET_AT_KEY) || '0');
    const diff = Date.now() - last;
    if (diff < TICKET_COOLDOWN_MS) {
      return Math.ceil((TICKET_COOLDOWN_MS - diff) / 1000);
    }
  } catch {}
  return 0;
}

function loadLocalTickets() {
  try {
    const raw = localStorage.getItem(BUZON_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalTickets(list) {
  try {
    localStorage.setItem(BUZON_LOCAL_KEY, JSON.stringify((list || []).slice(0, 120)));
  } catch {}
}

function compressImageToBase64(file, maxSide = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen no válido.'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadSupportImage(file) {
  if (!file) return '';
  try {
    const ext = (String(file.name || 'jpg').split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 6) || 'jpg';
    const filePath = `tickets/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { data, error } = await supabase.storage
      .from('reportes')
      .upload(filePath, file, { cacheControl: '3600', upsert: false });
    if (!error && data?.path) {
      const { data: pub } = supabase.storage.from('reportes').getPublicUrl(data.path);
      if (pub?.publicUrl) return pub.publicUrl;
    }
  } catch {}
  return compressImageToBase64(file);
}

export async function submitSupportTicket({
  userId = null,
  userEmail = '',
  categoria,
  titulo,
  episodio = '',
  nota = '',
  imagenUrl = '',
}) {
  const remaining = getTicketCooldownRemainingSec();
  if (remaining > 0) {
    throw new Error(`Espera ${remaining}s antes de enviar otra solicitud.`);
  }

  const cleanImg = String(imagenUrl || '').trim();
  const entry = {
    id: `ticket-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    user_id: userId,
    usuario_email: userEmail || 'Invitado',
    categoria: categoria || TICKET_CATEGORIES[0],
    titulo: String(titulo || '').trim(),
    episodio: String(episodio || '').trim(),
    nota: String(nota || '').trim(),
    imagen_url: cleanImg,
    estado: 'Pendiente',
    created_at: new Date().toISOString(),
  };

  try {
    localStorage.setItem(LAST_TICKET_AT_KEY, String(Date.now()));
  } catch {}

  const local = loadLocalTickets();
  saveLocalTickets([entry, ...local]);

  try {
    let res = await supabase
      .from('buzon_usuarios')
      .insert({
        user_id: userId,
        usuario_email: entry.usuario_email,
        categoria: entry.categoria,
        titulo: entry.titulo,
        episodio: entry.episodio,
        nota: entry.nota,
        imagen_url: cleanImg,
        estado: 'Pendiente',
      })
      .select()
      .single();

    if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
      res = await supabase
        .from('buzon_usuarios')
        .insert({
          user_id: userId,
          usuario_email: entry.usuario_email,
          categoria: entry.categoria,
          titulo: entry.titulo,
          episodio: entry.episodio,
          nota: entry.nota,
          estado: 'Pendiente',
        })
        .select()
        .single();
    }

    if (!res.error && res.data) {
      const merged = cleanImg && !res.data.imagen_url ? { ...res.data, imagen_url: cleanImg } : res.data;
      saveLocalTickets([merged, ...local]);
      return merged;
    }
  } catch {}

  return entry;
}

export async function fetchSupportTickets() {
  const local = loadLocalTickets();
  try {
    const { data, error } = await supabase
      .from('buzon_usuarios')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(120);
    if (!error && Array.isArray(data)) {
      const mergedMap = new Map();
      [...data, ...local].forEach((t) => {
        if (t?.id) mergedMap.set(String(t.id), t);
      });
      return Array.from(mergedMap.values()).sort(
        (a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0)
      );
    }
  } catch {}
  return local;
}

export async function updateSupportTicketStatus(ticketId, nextStatus) {
  const local = loadLocalTickets().map((t) =>
    String(t.id) === String(ticketId) ? { ...t, estado: nextStatus } : t
  );
  saveLocalTickets(local);

  try {
    await supabase
      .from('buzon_usuarios')
      .update({ estado: nextStatus })
      .eq('id', ticketId);
  } catch {}
}

export async function deleteSupportTicket(ticketId) {
  const local = loadLocalTickets().filter((t) => String(t.id) !== String(ticketId));
  saveLocalTickets(local);

  try {
    await supabase.from('buzon_usuarios').delete().eq('id', ticketId);
  } catch {}
}
