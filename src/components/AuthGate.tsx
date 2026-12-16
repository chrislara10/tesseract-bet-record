import { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { Lock, LogIn, Mail, ShieldCheck, Sparkles, UserPlus } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { FREE_MAX_AI_SCANS_PER_MONTH, isEarlyAdopterTimestamp } from '../lib/cloudStore';
import { trackEvent } from '../lib/telemetry';
import { InfoModal, type InfoModalTab } from './InfoModal';

interface AuthGateProps {
  onContinueDemo: () => void;
}

function mapAuthError(err: unknown, mode: 'login' | 'register' | 'reset'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Ingresa un correo electrónico válido.';
    case 'auth/weak-password':
      return 'La contraseña es demasiado débil. Usa al menos 8 caracteres.';
    case 'auth/email-already-in-use':
      return 'No se pudo completar el registro. Si ya tienes cuenta, intenta iniciar sesión.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.';
    case 'auth/network-request-failed':
      return 'Error de conexión. Verifica tu internet e intenta de nuevo.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de inicio de sesión antes de terminar.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Correo o contraseña incorrectos.';
    default:
      if (mode === 'register') return 'No se pudo crear la cuenta. Revisa tus datos e intenta de nuevo.';
      if (mode === 'reset') return 'No se pudo procesar la recuperación. Intenta de nuevo en unos momentos.';
      return 'No se pudo iniciar sesión. Revisa tus credenciales e intenta de nuevo.';
  }
}

export function AuthGate({ onContinueDemo }: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [infoTab, setInfoTab] = useState<InfoModalTab | null>(null);

  async function handleResetPassword() {
    if (!auth) return;
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Escribe tu correo arriba y vuelve a tocar "¿Olvidaste tu contraseña?".');
      return;
    }
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setNotice('Si existe una cuenta asociada a ese correo, recibirás un enlace para restablecer tu contraseña.');
    } catch (err) {
      setError(mapAuthError(err, 'reset'));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    if (!auth || !googleProvider) return;
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      trackEvent('auth_signup_completed', { method: 'google' });
    } catch (err) {
      setError(mapAuthError(err, 'login'));
    } finally {
      setLoading(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!auth) return;
    setError('');
    setLoading(true);
    try {
      if (mode === 'register') {
        if (password.length < 8) {
          setError('La contraseña debe tener al menos 8 caracteres.');
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim() });
        }
        trackEvent('auth_signup_completed', { method: 'email' });
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      setError(mapAuthError(err, mode));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-32 w-[440px] h-[440px] rounded-full bg-[#0052cc]/22 blur-[110px] nb-orb-float"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -right-32 w-[400px] h-[400px] rounded-full bg-[#6554c0]/22 blur-[110px] nb-orb-float"
      />
      <div className="relative z-10 bj-card-solid w-full max-w-md p-7 space-y-6 nb-animate-in">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-pill bg-accent-soft border border-accent/40 text-accent-hi text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Seguridad bancaria · Diario privado</span>
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            Vault<span className="nb-gradient-text">Keeper</span>
          </h1>
          <p className="text-sm text-muted">
            Registra tus apuestas con IA Visión y controla tu bankroll. Nadie más puede ver tus registros.
          </p>
          <p className="text-[11px] text-faint">
            {isEarlyAdopterTimestamp()
              ? `Promo lanzamiento (hasta 31 dic): regístrate gratis y conserva 2 bankrolls de por vida (después será 1) · ${FREE_MAX_AI_SCANS_PER_MONTH} escaneos/mes · Sin tarjeta.`
              : `Plan gratis: 1 bankroll, ${FREE_MAX_AI_SCANS_PER_MONTH} escaneos/mes y registro manual ilimitado · Sin tarjeta.`}
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogle}
          className="w-full py-2.5 px-4 rounded-pill border border-rule bg-card hover:bg-paper-2 text-sm font-semibold text-ink flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-accent" aria-hidden="true" />
          <span>Continuar con Google</span>
        </button>

        <div className="flex items-center gap-3 text-xs text-muted">
          <div className="h-px flex-1 bg-rule" />
          <span>o con tu correo</span>
          <div className="h-px flex-1 bg-rule" />
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {error && (
            <div className="text-xs px-3.5 py-2.5 rounded-xl bg-error-soft text-error">
              {error}
            </div>
          )}
          {notice && (
            <div className="text-xs px-3.5 py-2.5 rounded-xl bg-success-soft text-success">
              {notice}
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label htmlFor="auth-display-name" className="block text-xs font-semibold text-muted mb-1">
                Apodo
              </label>
              <input
                id="auth-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Cómo te llamamos"
                className="bj-input w-full"
                maxLength={80}
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-muted mb-1">
              Correo electrónico
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                className="bj-input w-full pl-10"
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="auth-password" className="block text-xs font-semibold text-muted">
                Contraseña
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResetPassword}
                  className="text-[11px] font-semibold text-accent-hi hover:underline cursor-pointer"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              )}
            </div>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : 'Tu contraseña'}
                className="bj-input w-full pl-10"
                minLength={mode === 'register' ? 8 : 6}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                required
              />
            </div>
          </div>

          <button type="submit" disabled={loading} className="bj-btn-primary w-full py-2.5">
            {mode === 'login' ? (
              <>
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>{loading ? 'Entrando...' : 'Iniciar sesión'}</span>
              </>
            ) : (
              <>
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>{loading ? 'Creando cuenta...' : 'Crear cuenta gratis'}</span>
              </>
            )}
          </button>
        </form>

        <div className="flex flex-col items-center gap-2 pt-2 border-t border-rule text-xs">
          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === 'login' ? 'register' : 'login'));
              setError('');
            }}
            className="font-semibold text-accent hover:text-accent-hi cursor-pointer"
          >
            {mode === 'login'
              ? '¿Primera vez aquí? Crea tu cuenta gratis'
              : '¿Ya tienes cuenta? Inicia sesión'}
          </button>
          <button
            type="button"
            onClick={onContinueDemo}
            className="text-muted hover:text-ink cursor-pointer"
          >
            Entrar en modo demo local (sin nube)
          </button>
          <div className="flex items-center gap-3 pt-1 text-[11px] text-faint">
            <button
              type="button"
              onClick={() => setInfoTab('privacy')}
              className="hover:text-ink cursor-pointer"
            >
              Privacidad
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() => setInfoTab('terms')}
              className="hover:text-ink cursor-pointer"
            >
              Términos
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() => setInfoTab('support')}
              className="hover:text-ink cursor-pointer"
            >
              Soporte
            </button>
          </div>
        </div>
      </div>
      {infoTab && (
        <InfoModal tab={infoTab} onChangeTab={setInfoTab} onClose={() => setInfoTab(null)} />
      )}
    </div>
  );
}
