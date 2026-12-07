import { useState } from 'react';
import { Lock, Mail, UserCheck } from 'lucide-react';
import { ensureUserProfile, supabase } from '../lib/supabase';

export default function AuthScreen({ onGuestAccess, onAuthSuccess }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!email.trim() || password.length < 6) {
      setErrorMsg('Ingresa un correo válido y una contraseña de al menos 6 caracteres.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data?.user) {
          onAuthSuccess?.(data.user);
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;

        if (data?.user) {
          const { error: profileError } = await ensureUserProfile(data.user);
          if (profileError) {
            console.warn('No se pudo insertar perfil inmediato:', profileError.message);
          }

          if (data.session) {
            onAuthSuccess?.(data.user);
          } else {
            setInfoMsg(
              'Cuenta creada y perfil registrado con rol "usuario". Revisa tu correo para confirmar o inicia sesión.'
            );
            setMode('login');
          }
        }
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Ocurrió un error al autenticar.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-zinc-100 flex flex-col justify-between px-4 py-8">
      <div className="max-w-md w-full mx-auto flex items-center justify-between">
        <span className="text-2xl font-black tracking-tighter text-[#E50914] uppercase">
          Krono<span className="text-white">Anime</span>
        </span>
        <button
          type="button"
          onClick={onGuestAccess}
          className="text-xs font-semibold text-zinc-300 hover:text-white transition-colors"
        >
          Invitado ›
        </button>
      </div>

      <div className="w-full max-w-md mx-auto bg-[#161616] border border-white/10 rounded-xl p-6 sm:p-8 shadow-xl my-auto">
        <h1 className="text-2xl font-bold tracking-tight text-white mb-1.5">
          {mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
        </h1>
        <p className="text-xs text-zinc-400 mb-6">
          Disfruta anime y películas en HD sin límites
        </p>

        <div className="grid grid-cols-2 gap-1 p-1 bg-[#0A0A0A] rounded-lg border border-white/5 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg('');
              setInfoMsg('');
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors ${
              mode === 'login'
                ? 'bg-[#262626] text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg('');
              setInfoMsg('');
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors ${
              mode === 'register'
                ? 'bg-[#262626] text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Registrarse
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="relative">
            <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Correo electrónico"
              autoComplete="email"
              className="w-full bg-[#262626] border border-white/10 rounded-md pl-10 pr-3.5 py-3 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-white/40"
              required
            />
          </div>

          <div className="relative">
            <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Contraseña (mín. 6 caracteres)"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              className="w-full bg-[#262626] border border-white/10 rounded-md pl-10 pr-3.5 py-3 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-white/40"
              required
            />
          </div>

          {errorMsg && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-md px-3.5 py-2.5">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-3.5 py-2.5">
              {infoMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-sm font-bold text-white transition-colors"
          >
            {loading
              ? 'Procesando...'
              : mode === 'login'
                ? 'Iniciar sesión'
                : 'Crear cuenta'}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-[11px] uppercase tracking-wider text-zinc-500">o</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <button
          type="button"
          onClick={onGuestAccess}
          className="w-full py-2.5 rounded-md bg-transparent hover:bg-white/5 border border-white/20 text-xs font-semibold text-zinc-200 transition-colors flex items-center justify-center gap-2"
        >
          <UserCheck className="w-4 h-4 text-zinc-300" />
          Explorar como invitado
        </button>
      </div>

      <p className="text-center text-[11px] text-zinc-600">
        KronoAnime · Catálogo de anime y películas en HD
      </p>
    </div>
  );
}
