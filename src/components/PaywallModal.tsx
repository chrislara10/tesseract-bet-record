import { useEffect, useState } from 'react';
import { Check, Crown, Lock, Sparkles, X } from 'lucide-react';
import {
  FREE_MAX_AI_SCANS_PER_MONTH,
  FREE_MAX_BANKROLLS_STANDARD,
} from '../lib/cloudStore';
import { auth } from '../lib/firebase';
import { trackEvent } from '../lib/telemetry';

export type PaywallReason = 'bankrolls' | 'ai_scans' | 'upgrade';
export type BillingInterval = 'month' | 'year';

interface PaywallModalProps {
  reason: PaywallReason;
  aiScansUsed: number;
  bankrollCount: number;
  maxFreeBankrolls?: number;
  onClose: () => void;
  onFallbackLocalOcr?: () => void;
}

export function PaywallModal({
  reason,
  aiScansUsed,
  bankrollCount,
  maxFreeBankrolls = FREE_MAX_BANKROLLS_STANDARD,
  onClose,
  onFallbackLocalOcr,
}: PaywallModalProps) {
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('year');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const functionsUrl = (import.meta.env.VITE_FUNCTIONS_URL as string | undefined)?.trim();

  useEffect(() => {
    trackEvent('paywall_viewed', { reason });
  }, [reason]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function handleCheckout() {
    if (!functionsUrl || !auth?.currentUser) {
      setError(
        'Stripe Checkout estará activo en cuanto despliegues las Cloud Functions (ver FIREBASE_SETUP.md). Durante la beta con amigos puedes activar plan "pro" gratis desde Firebase Console.',
      );
      return;
    }
    setError('');
    setLoading(true);
    trackEvent('checkout_started', { interval: billingInterval, reason });
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`${functionsUrl.replace(/\/$/, '')}/createCheckoutSession`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          interval: billingInterval,
          successUrl: `${window.location.origin}/?upgrade=success`,
          cancelUrl: window.location.href,
        }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'No se pudo iniciar el pago con Stripe.');
      }
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al conectar con Stripe.');
    } finally {
      setLoading(false);
    }
  }

  const headline =
    reason === 'bankrolls'
      ? `Alcanzaste el límite de ${maxFreeBankrolls} ${maxFreeBankrolls === 1 ? 'bankroll gratis' : 'bankrolls gratis'}`
      : reason === 'ai_scans'
        ? `Usaste tus ${FREE_MAX_AI_SCANS_PER_MONTH} escaneos de tickets gratis de este mes`
        : 'Desbloquea todo el poder de VaultKeeper PRO';

  const subtext =
    reason === 'bankrolls'
      ? `Actualmente tienes ${bankrollCount}/${maxFreeBankrolls} ${maxFreeBankrolls === 1 ? 'bankroll activo' : 'bankrolls activos'}. Pasa a PRO para crear bankrolls ilimitados por deporte, reto o estrategia.`
      : reason === 'ai_scans'
        ? `Llevas ${aiScansUsed}/${FREE_MAX_AI_SCANS_PER_MONTH} tickets escaneados este mes. Puedes seguir gratis registrando apuestas manualmente o pasar a PRO para escaneos ilimitados.`
        : 'Lleva tu disciplina y control de apuestas al siguiente nivel con escaneo ilimitado y múltiples bankrolls.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bj-backdrop p-0 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="VaultKeeper PRO"
    >
      <div className="bj-card-solid w-full max-w-lg sm:my-auto rounded-b-none sm:rounded-3xl overflow-hidden nb-animate-in">
        {/* Cobalt-Violet Hero Banner */}
        <div className="nb-account-card rounded-none border-x-0 border-t-0 p-6 space-y-2">
          <div className="relative z-10 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-pill bg-white/15 text-white text-xs font-bold">
              <Crown className="w-3.5 h-3.5 text-[#ffab00]" aria-hidden="true" />
              <span>VaultKeeper PRO</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <h2 className="relative z-10 font-display text-2xl font-bold text-white pt-1">
            {headline}
          </h2>
          <p className="relative z-10 text-xs text-white/80 leading-relaxed">{subtext}</p>
        </div>

        {/* Plan Comparison */}
        <div className="p-6 space-y-5">
          {/* Free vs PRO compact comparison table */}
          <div className="rounded-2xl bg-paper-2/70 border border-rule overflow-hidden text-xs">
            <div className="grid grid-cols-12 px-3.5 py-2 border-b border-rule text-[11px] font-semibold text-muted">
              <span className="col-span-6">Función</span>
              <span className="col-span-3 text-center">Gratis</span>
              <span className="col-span-3 text-center text-accent-hi">PRO</span>
            </div>
            {[
              { label: 'Apuestas manuales, Excel y 8 vistas', free: 'Ilimitado', pro: 'Ilimitado' },
              {
                label: 'Escaneo de tickets (OCR / IA)',
                free: `${FREE_MAX_AI_SCANS_PER_MONTH} / mes`,
                pro: 'Ilimitado',
              },
              {
                label: 'Bankrolls activos',
                free: maxFreeBankrolls === 1 ? '1 bankroll' : `Hasta ${maxFreeBankrolls} (Beta)`,
                pro: 'Ilimitados',
              },
            ].map((row) => (
              <div
                key={row.label}
                className="grid grid-cols-12 px-3.5 py-2 border-b last:border-b-0 border-rule/70 items-center"
              >
                <span className="col-span-6 text-ink-2 font-medium">{row.label}</span>
                <span className="col-span-3 text-center num text-muted">{row.free}</span>
                <span className="col-span-3 text-center num font-bold text-success inline-flex items-center justify-center gap-1">
                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                  {row.pro}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-2.5">
            <div className="grid grid-cols-2 bg-paper-2 p-1 rounded-xl border border-rule text-xs font-semibold">
              <button
                type="button"
                disabled={loading}
                onClick={() => setBillingInterval('month')}
                className={`py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                  billingInterval === 'month'
                    ? 'bg-card text-ink shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Mensual ($129)
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => setBillingInterval('year')}
                className={`py-2 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                  billingInterval === 'year'
                    ? 'bg-accent text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <span>Anual ($999)</span>
                <span className="px-1.5 py-0.5 rounded-pill text-[9px] font-bold bg-success text-white">
                  −35%
                </span>
              </button>
            </div>

            <div className="rounded-2xl bg-paper-2 border border-rule p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-muted">
                  {billingInterval === 'year' ? 'Plan anual · ~$83 MXN/mes' : 'Plan mensual'}
                </div>
                <div className="font-display text-2xl font-bold text-ink">
                  {billingInterval === 'year' ? '$999' : '$129'}{' '}
                  <span className="text-xs font-normal text-muted">
                    {billingInterval === 'year' ? 'MXN / año' : 'MXN / mes'}
                  </span>
                </div>
              </div>
              <span className="text-[11px] text-success font-semibold px-2.5 py-1 rounded-pill bg-success-soft text-right">
                {billingInterval === 'year' ? 'Ahorra $549 MXN' : 'Cancela cuando quieras'}
              </span>
            </div>
          </div>

          {error && (
            <div className="text-xs px-3.5 py-2.5 rounded-xl bg-pending-soft/60 border border-pending/30 text-ink-2">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              disabled={loading}
              onClick={handleCheckout}
              className="bj-btn-primary w-full py-3"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{loading ? 'Abriendo Stripe Checkout...' : 'Activar VaultKeeper PRO'}</span>
            </button>

            {reason === 'ai_scans' && onFallbackLocalOcr && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onFallbackLocalOcr();
                }}
                className="bj-btn-secondary w-full text-xs"
              >
                Seguir gratis con OCR local (Tesseract)
              </button>
            )}

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted pt-1">
              <Lock className="w-3 h-3" aria-hidden="true" />
              <span>Pago seguro vía Stripe · Tu plan se activa automáticamente</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
