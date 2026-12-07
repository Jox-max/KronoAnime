import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://bydvviwogtkaauswpjhj.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_-cFjbcQBCffxdPWWdqgupg_1CoqrGKu';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

/**
 * Fetches the logged-in user's role from public.perfiles.
 * Defaults to 'usuario' if no profile row exists yet.
 */
export async function fetchUserRole(userId) {
  if (!userId) return 'invitado';

  const { data, error } = await supabase
    .from('perfiles')
    .select('rol')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    console.warn('Error leyendo rol en perfiles:', error.message);
    return 'usuario';
  }

  const normalizedRole = String(data?.rol || '').trim().toLowerCase();
  return normalizedRole === 'admin' ? 'admin' : 'usuario';
}

/**
 * Fetches role and active_session_id in a single round-trip.
 */
export async function fetchUserProfileSession(userId) {
  if (!userId) return { role: 'invitado', activeSessionId: null };

  const { data, error } = await supabase
    .from('perfiles')
    .select('rol, active_session_id')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    // Fallback si la columna active_session_id aún no existe
    if (error.code === '42703' || error.code === 'PGRST204') {
      return { role: await fetchUserRole(userId), activeSessionId: null };
    }
    console.warn('Error leyendo perfil en perfiles:', error.message);
    return { role: 'usuario', activeSessionId: null };
  }

  const normalizedRole = String(data?.rol || '').trim().toLowerCase();
  return {
    role: normalizedRole === 'admin' ? 'admin' : 'usuario',
    activeSessionId: data?.active_session_id || null,
  };
}

/**
 * Inserts a newly registered user into public.perfiles with rol = 'usuario'.
 * Falls back to inserting without email if the table does not include an email column.
 */
export async function ensureUserProfile(user) {
  if (!user?.id) return { error: null };

  const primaryPayload = {
    id: user.id,
    email: user.email ?? null,
    rol: 'usuario',
  };

  const { error } = await supabase
    .from('perfiles')
    .upsert(primaryPayload, { onConflict: 'id' });

  if (error && (error.code === 'PGRST204' || error.message?.includes('email'))) {
    const { error: fallbackError } = await supabase
      .from('perfiles')
      .upsert({ id: user.id, rol: 'usuario' }, { onConflict: 'id' });
    return { error: fallbackError };
  }

  return { error };
}
