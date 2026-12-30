import { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  Check,
  Copy,
  ExternalLink,
  Lock,
  LogIn,
  Mail,
  Play,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import {
  FREE_MAX_BANKROLLS_BETA,
  FREE_RECURRING_SCANS_PER_MONTH,
  FREE_WELCOME_SCANS_PER_MONTH,
  isEarlyAdopterTimestamp,
} from '../lib/cloudStore';
import {
  captureReferralFromUrl,
  getStoredReferral,
  isEmbeddedWebView,
  trackEvent,
} from '../lib/telemetry';
import { InfoModal, type InfoModalTab } from './InfoModal';
import {
  PRIMARY_H1_TEXT,
  PublicLandingFooter,
  PublicLandingSections,
} from './PublicLandingSections';

export interface AuthGateProps {
  onContinueDemo: () => void;
  authInitializing?: boolean;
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
      if (mode === 'register')
        return 'No se pudo crear la cuenta. Revisa tus datos e intenta de nuevo.';
      if (mode === 'reset')
        return 'No se pudo procesar la recuperación. Intenta de nuevo en unos momentos.';
      return 'No se pudo iniciar sesión. Revisa tus credenciales e intenta de nuevo.';
  }
}

export function AuthGate({ onContinueDemo, authInitializing = false }: AuthGateProps) {
  const [refHandle] = useState<string | null>(() =>
    typeof window !== 'undefined' ? captureReferralFromUrl(window.location.search) : null,
  );
  const [inWebView] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? isEmbeddedWebView(navigator.userAgent) : false,
  );
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [mode, setMode] = useState<'login' | 'register'>(() =>
    typeof window !== 'undefined' && (window.location.hash === '#registro' || Boolean(refHandle))
      ? 'register'
      : 'login',
  );
  useEffect(() => {
    if (
      window.location.hash === '#registro' ||
      window.location.hash === '#acceso' ||
      Boolean(refHandle)
    ) {
      document.getElementById('acceso')?.scrollIntoView({ block: 'center' });
    }
  }, [refHandle]);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [infoTab, setInfoTab] = useState<InfoModalTab | null>(null);

  const authBusy = loading || authInitializing;

  function getEntrySource(): string {
    if (typeof window === 'undefined') return 'direct';
    if (refHandle || getStoredReferral()) return 'public_bankroll_ref';
    return window.location.hash === '#registro' ? 'calculator_cta' : 'landing';
  }

  async function handleCopyCurrentUrl() {
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // ignore clipboard errors inside restricted WebViews
    }
  }

  function handleStartDemo(placement: string) {
    trackEvent('demo_started', { placement, source: getEntrySource() });
    onContinueDemo();
  }

  function selectAuthMode(nextMode: 'login' | 'register') {
    setMode(nextMode);
    setError('');
    setNotice('');
  }

  async function handleResetPassword() {
    if (!auth || authInitializing) return;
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
      setNotice(
        'Si existe una cuenta asociada a ese correo, recibirás un enlace para restablecer tu contraseña.',
      );
    } catch (err) {
      setError(mapAuthError(err, 'reset'));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    if (!auth || !googleProvider || authInitializing) return;
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      const activeRef = refHandle ?? getStoredReferral();
      trackEvent('auth_signup_completed', {
        method: 'google',
        source: getEntrySource(),
        ref_handle: activeRef,
      });
      if (activeRef) {
        trackEvent('signup_from_ref', { method: 'google', ref_handle: activeRef });
      }
    } catch (err) {
      setError(mapAuthError(err, 'login'));
    } finally {
      setLoading(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!auth || authInitializing) return;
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
        const activeRef = refHandle ?? getStoredReferral();
        trackEvent('auth_signup_completed', {
          method: 'email',
          source: getEntrySource(),
          ref_handle: activeRef,
        });
        if (activeRef) {
          trackEvent('signup_from_ref', { method: 'email', ref_handle: activeRef });
        }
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
    <div className="relative min-h-screen overflow-x-clip">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-32 w-[440px] h-[440px] rounded-full bg-[#0052cc]/22 blur-[110px] nb-orb-float"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -right-32 w-[400px] h-[400px] rounded-full bg-[#6554c0]/22 blur-[110px] nb-orb-float"
      />

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
        {/* Navegación pública superior */}
        <header className="flex items-center justify-between gap-4 pb-6 sm:pb-10">
          <a href="/" className="inline-flex items-center gap-2.5 no-underline group">
            <img
              src="/icon.svg"
              alt="Logo de VaultKeeper"
              width={36}
              height={36}
              className="w-9 h-9 rounded-xl shadow-sm"
            />
            <span className="font-display text-xl font-bold tracking-tight text-ink">
              Vault<span className="nb-gradient-text">Keeper</span>
            </span>
          </a>

          <nav aria-label="Secciones de portada" className="hidden md:flex items-center gap-6 text-xs font-semibold text-muted">
            <a href="#funciones" className="hover:text-ink transition-colors no-underline">
              Cómo funciona
            </a>
            <a href="#calculadoras" className="hover:text-ink transition-colors no-underline">
              Calculadoras
            </a>
            <a href="#vs-excel" className="hover:text-ink transition-colors no-underline">
              Vs Excel
            </a>
            <a href="#planes" className="hover:text-ink transition-colors no-underline">
              Planes
            </a>
            <a href="#preguntas-frecuentes" className="hover:text-ink transition-colors no-underline">
              Preguntas frecuentes
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleStartDemo('header')}
              className="bj-btn-secondary text-xs px-3.5"
            >
              <Play className="w-3.5 h-3.5 text-accent-hi" aria-hidden="true" />
              <span>Demo sin cuenta</span>
            </button>
          </div>
        </header>

        <main>
          {/* Hero + Tarjeta de Acceso arriba del pliegue */}
          <section className="grid gap-8 lg:grid-cols-12 lg:items-center">
            {/* Columna Hero */}
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-pill bg-accent-soft border border-accent/40 text-accent-hi text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Diario privado · Compatible con Excel · No somos casa de apuestas</span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight text-ink leading-[1.14]">
                {PRIMARY_H1_TEXT}
              </h1>

              <p className="text-sm sm:text-base text-ink-2 leading-relaxed max-w-2xl">
                <strong className="text-ink">VaultKeeper es un diario privado de apuestas deportivas</strong>{' '}
                para separar tu <strong className="text-ink">Bankroll</strong> por sportsbook,
                escanear tickets con IA en segundos y medir tu{' '}
                <strong className="text-ink">ROI</strong> y <strong className="text-ink">CLV</strong>{' '}
                reales en <strong className="text-ink">MXN, USD o EUR</strong>.
              </p>

              <ul className="grid gap-2.5 sm:grid-cols-2 text-xs sm:text-sm text-muted pt-1">
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                  <span>Apuestas simples, Parlays y Freebets</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                  <span>Escanea tickets con IA desde tu celular</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                  <span>Importa y exporta Excel (.xlsx y .csv)</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                  <span>Tarjetas 9:16 y 4:5 en moneda o unidades</span>
                </li>
              </ul>

              <a
                href="#calculadoras"
                className="md:hidden inline-flex items-center min-h-[44px] text-sm font-semibold text-accent-hi"
              >
                Ver calculadoras gratuitas →
              </a>
              <div className="flex flex-wrap items-center gap-3 pt-1 sm:pt-2">
                <a
                  href="#acceso"
                  onClick={() => selectAuthMode('register')}
                  className="bj-btn-primary min-h-[44px] py-2.5 px-5 no-underline"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Crear cuenta gratis</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleStartDemo('hero')}
                  className="bj-btn-secondary min-h-[44px] py-2.5 px-5"
                >
                  <Play className="w-4 h-4 text-accent-hi" aria-hidden="true" />
                  <span>Probar demo sin cuenta</span>
                </button>
              </div>
            </div>

            {/* Columna Tarjeta de Acceso (0 clics extra para iniciar sesión) */}
            <div id="acceso" className="lg:col-span-5">
              <span id="registro" aria-hidden="true" />
              <div className="bj-card-solid w-full max-w-md mx-auto lg:max-w-none p-6 sm:p-7 space-y-5 nb-animate-in">
                <div className="space-y-1.5">
                  <h2 className="font-display text-xl font-bold text-ink">
                    {mode === 'login' ? 'Inicia sesión en tu cuenta' : 'Crea tu cuenta gratis'}
                  </h2>
                  <p className="text-[11px] text-faint leading-relaxed">
                    {isEarlyAdopterTimestamp()
                      ? `Promo fundadores (hasta 31 mar 2027): conserva ${FREE_MAX_BANKROLLS_BETA} Bankrolls gratis de por vida · ${FREE_WELCOME_SCANS_PER_MONTH} escaneos el 1er mes (${FREE_RECURRING_SCANS_PER_MONTH}/mes después) · Sin tarjeta.`
                      : `Plan gratis: 1 Bankroll, ${FREE_WELCOME_SCANS_PER_MONTH} escaneos el 1er mes (${FREE_RECURRING_SCANS_PER_MONTH}/mes después) y registro manual ilimitado · Sin tarjeta.`}
                  </p>
                  {refHandle && (
                    <div className="text-xs px-3 py-2 rounded-xl bg-accent-soft/60 border border-accent/30 text-accent-hi font-medium">
                      Invitado desde <span className="font-mono font-bold">@{refHandle}</span> · Crea tu cuenta gratis para llevar tu Bankroll.
                    </div>
                  )}
                </div>

                {inWebView && (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 space-y-2 text-xs text-amber-100">
                    <p className="leading-relaxed">
                      <strong>¿Abriste desde Telegram, TikTok o Instagram?</strong> Regístrate con tu correo aquí abajo, o abre en Chrome/Safari para entrar con Google.
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyCurrentUrl}
                      className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-500/15 hover:bg-amber-500/25 text-xs font-semibold text-amber-50 cursor-pointer"
                    >
                      {copiedUrl ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Enlace copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copiar enlace para Chrome / Safari</span>
                          <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                )}

                {!inWebView && (
                  <>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={handleGoogle}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-pill border border-rule bg-card hover:bg-paper-2 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-ink flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-accent" aria-hidden="true" />
                      <span>Continuar con Google</span>
                    </button>

                    <div className="flex items-center gap-3 text-xs text-muted">
                      <div className="h-px flex-1 bg-rule" />
                      <span>o con tu correo</span>
                      <div className="h-px flex-1 bg-rule" />
                    </div>
                  </>
                )}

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
                      <label
                        htmlFor="auth-display-name"
                        className="block text-xs font-semibold text-muted mb-1"
                      >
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
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-semibold text-muted mb-1"
                    >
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
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-semibold text-muted"
                      >
                        Contraseña
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          disabled={authBusy}
                          onClick={handleResetPassword}
                          className="min-h-[44px] px-1 inline-flex items-center text-[11px] font-semibold text-accent-hi hover:underline disabled:opacity-50 cursor-pointer"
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
                        placeholder={
                          mode === 'register' ? 'Mínimo 8 caracteres' : 'Tu contraseña'
                        }
                        className="bj-input w-full pl-10"
                        minLength={mode === 'register' ? 8 : 6}
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        required
                      />
                    </div>
                  </div>

                  <button type="submit" disabled={authBusy} className="bj-btn-primary w-full min-h-[44px] py-2.5">
                    {mode === 'login' ? (
                      <>
                        <LogIn className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {loading
                            ? 'Entrando...'
                            : authInitializing
                              ? 'Conectando acceso seguro...'
                              : 'Iniciar sesión'}
                        </span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {loading
                            ? 'Creando cuenta...'
                            : authInitializing
                              ? 'Conectando acceso seguro...'
                              : 'Crear cuenta gratis'}
                        </span>
                      </>
                    )}
                  </button>
                </form>

                {inWebView && (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleGoogle}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-pill border border-rule bg-card hover:bg-paper-2 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-muted flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                    <span>Intentar continuar con Google</span>
                  </button>
                )}

                <div className="flex flex-col items-center gap-1 pt-2 border-t border-rule text-xs">
                  <button
                    type="button"
                    onClick={() => selectAuthMode(mode === 'login' ? 'register' : 'login')}
                    className="min-h-[44px] px-2 inline-flex items-center font-semibold text-accent hover:text-accent-hi cursor-pointer"
                  >
                    {mode === 'login'
                      ? '¿Primera vez aquí? Crea tu cuenta gratis'
                      : '¿Ya tienes cuenta? Inicia sesión'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartDemo('auth_card')}
                    className="min-h-[44px] px-2 inline-flex items-center text-muted hover:text-ink cursor-pointer"
                  >
                    Entrar en modo demo sin cuenta
                  </button>
                  <div className="flex items-center gap-2 text-[11px] text-faint">
                    <button
                      type="button"
                      onClick={() => setInfoTab('privacy')}
                      className="min-h-[44px] px-2 inline-flex items-center hover:text-ink cursor-pointer"
                    >
                      Privacidad
                    </button>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => setInfoTab('terms')}
                      className="min-h-[44px] px-2 inline-flex items-center hover:text-ink cursor-pointer"
                    >
                      Términos
                    </button>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => setInfoTab('support')}
                      className="min-h-[44px] px-2 inline-flex items-center hover:text-ink cursor-pointer"
                    >
                      Soporte
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <PublicLandingSections
            onContinueDemo={() => handleStartDemo('pricing')}
            onSelectAuthMode={selectAuthMode}
          />
        </main>

        <PublicLandingFooter onOpenInfo={setInfoTab} />
      </div>

      {infoTab && (
        <InfoModal tab={infoTab} onChangeTab={setInfoTab} onClose={() => setInfoTab(null)} />
      )}
    </div>
  );
}
