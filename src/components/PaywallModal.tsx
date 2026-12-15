import { useState } from 'react';
import { Check, Crown, Lock, Sparkles, X } from 'lucide-react';
import { FREE_MAX_AI_SCANS_PER_MONTH, FREE_MAX_BANKROLLS } from '../lib/cloudStore';
import { auth } from '../lib/firebase';

export type PaywallReason = 'bankrolls' | 'ai_scans' | 'upgrade';

interface PaywallModalProps {
  reason: PaywallReason;
  aiScansUsed: number;
  bankrollCount: number;
  onClose: () => void;
  onFallbackLocalOcr?: () => void;
}

export function PaywallModal({
  reason,
  aiScansUsed,
  bankrollCount,
  onClose,
  onFallbackLocalOcr,
}: PaywallModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const functionsUrl = (import.meta.env.VITE_FUNCTIONS_URL as string | undefined)?.trim();

  async function handleCheckout() {
    if (!functionsUrl || !auth?.currentUser) {
      setError(
        'Stripe Checkout estará activo en cuanto despliegues las Cloud Functions (ver FIREBASE_SETUP.md). Durante la beta con amigos puedes activar plan "pro" gratis desde Firebase Console.',
      );
      return;
    }
    setError('');
    setLoading(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`${functionsUrl.replace(/\/$/, '')}/createCheckoutSession`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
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
      ? `Alcanzaste el límite de ${FREE_MAX_BANKROLLS} bankrolls gratis`
      : reason === 'ai_scans'
        ? `Usaste tus ${FREE_MAX_AI_SCANS_PER_MONTH} escaneos IA gratis de este mes`
        : 'Desbloquea todo el poder de VaultKeeper PRO';

  const subtext =
    reason === 'bankrolls'
      ? `Actualmente tienes ${bankrollCount}/${FREE_MAX_BANKROLLS} bankrolls activos. Pasa a PRO para crear bankrolls ilimitados por deporte, reto o estrategia.`
      : reason === 'ai_scans'
        ? `Llevas ${aiScansUsed}/${FREE_MAX_AI_SCANS_PER_MONTH} boletos escaneados con Gemini 4 este mes. Puedes seguir gratis con registro manual / OCR local o pasar a PRO para escaneos ilimitados.`
        : 'Lleva tu disciplina y control de apuestas al siguiente nivel con IA ilimitada y múltiples bankrolls.';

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
          <ul className="space-y-2.5 text-sm text-ink-2">
            {[
              'Bankrolls ilimitados (separa Principal, Retos, NBA, Fútbol o Live)',
              'Escáner IA Visión (Gemini 4) ilimitado — lee ✅/❌, Parlays y SGP al instante',
              'Sincronización privada en la nube entre celular y computadora',
              'Asistente de Bankroll (Flat Units + Kelly 0.25×) y las 8 vistas analíticas',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-success-soft text-success flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span className="text-xs sm:text-sm">{item}</span>
              </li>
            ))}
          </ul>

          <div className="rounded-2xl bg-paper-2 border border-rule p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-muted">Plan mensual</div>
              <div className="font-display text-2xl font-bold text-ink">
                $129 <span className="text-xs font-normal text-muted">MXN / mes</span>
              </div>
            </div>
            <span className="text-[11px] text-success font-semibold px-2.5 py-1 rounded-pill bg-success-soft">
              Cancela cuando quieras
            </span>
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
