import { useEffect, useState } from 'react';
import { Check, Copy, FileText, HelpCircle, Lock, ShieldCheck, X } from 'lucide-react';

export type InfoModalTab = 'privacy' | 'terms' | 'support';

interface InfoModalProps {
  tab: InfoModalTab;
  onChangeTab: (tab: InfoModalTab) => void;
  onClose: () => void;
}

export function InfoModal({ tab, onChangeTab, onClose }: InfoModalProps) {
  const [copiedDiag, setCopiedDiag] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function copyDiagnostics() {
    const info = [
      'App: VaultKeeper Web',
      `Fecha UTC: ${new Date().toISOString()}`,
      `Pantalla: ${window.innerWidth}x${window.innerHeight}`,
      `Plataforma: ${navigator.platform || 'unknown'}`,
      `Idioma: ${navigator.language || 'es'}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(info);
      setCopiedDiag(true);
      window.setTimeout(() => setCopiedDiag(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bj-backdrop p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Información legal y soporte"
      onClick={onClose}
    >
      <div
        className="bj-card-solid w-full max-w-lg rounded-b-none sm:rounded-3xl overflow-hidden nb-animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-rule flex items-center justify-between gap-3 bg-[#111f38]/80">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-accent-hi" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-ink">
              VaultKeeper · Centro de Confianza
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-paper-2 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-3 bg-paper-2 p-1 rounded-xl border border-rule text-xs font-semibold">
            <button
              type="button"
              onClick={() => onChangeTab('privacy')}
              className={`py-1.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'privacy' ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Privacidad</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('terms')}
              className={`py-1.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'terms' ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Términos</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('support')}
              className={`py-1.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'support' ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Soporte</span>
            </button>
          </div>
        </div>

        <div className="p-6 text-xs text-ink-2 leading-relaxed space-y-3 max-h-[65vh] overflow-y-auto">
          {tab === 'privacy' && (
            <>
              <p>
                <strong className="text-ink">Aislamiento estricto:</strong> tus apuestas, saldos y
                movimientos de caja se almacenan bajo tu identificador único de usuario. Ningún otro
                usuario puede leer ni modificar tus registros.
              </p>
              <p>
                <strong className="text-ink">Escaneo de boletos:</strong> IA Visión envía la captura a Google Gemini para extraer los datos del ticket. El tratamiento y la conservación dependen de las condiciones de Google. Oculta datos personales y verifica los campos antes de guardar. El OCR local procesa la imagen en tu navegador. Consulta las <a className="text-accent-hi" href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer">condiciones de Gemini</a>.
              </p>
              <p>
                <strong className="text-ink">Pagos:</strong> las suscripciones PRO se procesan
                directamente en Stripe; VaultKeeper nunca almacena números de tarjeta.
              </p>
            </>
          )}

          {tab === 'terms' && (
            <>
              <p>
                <strong className="text-ink">Uso informativo:</strong> VaultKeeper es una herramienta
                personal de registro y analítica deportiva. No opera como casa de apuestas ni ofrece
                asesoría financiera o garantías de ganancia.
              </p>
              <p>
                <strong className="text-ink">Suscripción PRO:</strong> puedes gestionar o cancelar tu
                suscripción mensual en cualquier momento desde el portal de Stripe en tu menú de
                cuenta.
              </p>
              <p>
                <strong className="text-ink">Juego responsable:</strong> apuesta únicamente montos que
                puedas permitirte perder y respeta tus límites de bankroll.
              </p>
            </>
          )}

          {tab === 'support' && (
            <>
              <p>
                ¿Encontraste un error al escanear un boleto o tienes dudas sobre tu cuenta o
                suscripción PRO?
              </p>
              <div className="rounded-xl bg-paper-2 border border-rule p-3.5 space-y-2">
                <div className="text-muted">Correo de soporte directo</div>
                <a
                  href="mailto:soporte@vaultkeeper.bet?subject=Soporte%20VaultKeeper"
                  className="text-sm font-bold text-accent-hi hover:underline block"
                >
                  soporte@vaultkeeper.bet
                </a>
                <button
                  type="button"
                  onClick={() => void copyDiagnostics()}
                  className="bj-btn-secondary text-[11px] min-h-[32px] px-3 mt-1"
                >
                  {copiedDiag ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                      <span>Diagnóstico copiado (sin datos privados)</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiar diagnóstico técnico</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-muted">
                Tip: también puedes exportar tu respaldo completo en <code>.xlsx</code> o{' '}
                <code>.csv</code> en cualquier momento desde el menú <strong>Datos</strong>.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
