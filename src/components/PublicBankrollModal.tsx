import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  EyeOff,
  Globe,
  Lock,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { validatePublicHandle } from '../../functions/src/shared/publicBankrollProjection';
import {
  checkHandleAvailability,
  publishPublicBankroll,
  unpublishPublicBankroll,
} from '../lib/publicBankrollClient';
import type { BankrollProfile } from '../types/bet';

export interface PublicBankrollModalProps {
  bankroll: BankrollProfile;
  defaultDisplayName: string;
  unitValue: number;
  isStrictLocked: boolean;
  onUpdated: (patch: Partial<BankrollProfile>) => void;
  onOpenRecapCard: (handle: string, strictMode: boolean) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export function PublicBankrollModal({
  bankroll,
  defaultDisplayName,
  unitValue,
  isStrictLocked,
  onUpdated,
  onOpenRecapCard,
  onNotify,
  onClose,
}: PublicBankrollModalProps) {
  const [handleInput, setHandleInput] = useState(bankroll.publicHandle ?? '');
  const [unitsOnly, setUnitsOnly] = useState(bankroll.publicUnitsOnly !== false);
  const [customUnit, setCustomUnit] = useState(unitValue > 0 ? String(unitValue) : '');
  const [wantStrict, setWantStrict] = useState(isStrictLocked || Boolean(bankroll.strictMode));
  const [strictStep2Open, setStrictStep2Open] = useState(false);
  const [strictAck, setStrictAck] = useState(false);

  const [availability, setAvailability] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [availMsg, setAvailMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const activeHandle = bankroll.publicHandle ?? '';
  const isPublished = Boolean(bankroll.publicEnabled && activeHandle);
  const cleanHandle = handleInput.trim().toLowerCase().replace(/^@+/, '');
  const parsedUnit = Number(customUnit);
  const effectiveUnit = Number.isFinite(parsedUnit) && parsedUnit > 0 ? parsedUnit : unitValue;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!cleanHandle) {
      setAvailability('idle');
      setAvailMsg('');
      return;
    }
    if (cleanHandle === activeHandle) {
      setAvailability('available');
      setAvailMsg('Tu alias actual');
      return;
    }
    const localCheck = validatePublicHandle(cleanHandle);
    if (!localCheck.ok) {
      setAvailability('invalid');
      setAvailMsg(localCheck.error);
      return;
    }
    setAvailability('checking');
    setAvailMsg('Verificando disponibilidad…');
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkHandleAvailability(cleanHandle);
        if (res.available) {
          setAvailability('available');
          setAvailMsg('Disponible');
        } else {
          setAvailability('taken');
          setAvailMsg(res.reason || 'En uso. Prueba otro alias.');
        }
      } catch {
        setAvailability('idle');
        setAvailMsg('');
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [cleanHandle, activeHandle]);

  async function submitPublish(enableStrict: boolean) {
    setError('');
    const check = validatePublicHandle(cleanHandle);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (unitsOnly && effectiveUnit <= 0) {
      setError('Configura tu valor de 1 unidad (> 0) para ocultar montos en dinero.');
      return;
    }
    setBusy(true);
    try {
      const res = await publishPublicBankroll({
        bankrollId: bankroll.id,
        handle: check.handle,
        unitsOnly,
        unitValueOverride: effectiveUnit > 0 ? effectiveUnit : undefined,
        strictMode: enableStrict,
        displayName: defaultDisplayName || check.handle,
      });
      onUpdated({
        publicHandle: res.snapshot.handle,
        publicEnabled: true,
        publicUnitsOnly: unitsOnly,
        strictMode: res.snapshot.strictMode,
        strictLockedAt: res.snapshot.strictLockedAt ?? bankroll.strictLockedAt,
      });
      setStrictStep2Open(false);
      onNotify(`Bankroll publicado en vaultkeeper.bet/b/${res.snapshot.handle}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo publicar tu Bankroll.');
    } finally {
      setBusy(false);
    }
  }

  function handlePrimarySubmit() {
    if (wantStrict && !isStrictLocked && !bankroll.strictMode) {
      setStrictAck(false);
      setStrictStep2Open(true);
      return;
    }
    void submitPublish(isStrictLocked || Boolean(bankroll.strictMode));
  }

  async function handlePause() {
    if (!activeHandle) return;
    setError('');
    setBusy(true);
    try {
      await unpublishPublicBankroll(activeHandle);
      onUpdated({ publicEnabled: false });
      onNotify('Enlace público pausado. Tu alias sigue reservado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo pausar el enlace.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyLink() {
    if (!activeHandle || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(`https://vaultkeeper.bet/b/${activeHandle}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify(`https://vaultkeeper.bet/b/${activeHandle}`);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bj-backdrop p-0 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Configurar Bankroll Público"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="bj-card-solid w-full max-w-lg sm:my-auto rounded-b-none sm:rounded-3xl overflow-hidden nb-animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-rule bg-[#111f38]/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-accent-hi shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Bankroll Público · {bankroll.name}
              </h2>
              <p className="text-[11px] text-muted">
                Comparte tu historial verificable con 1 enlace en Telegram, X o WhatsApp
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración de Bankroll Público"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-paper-2 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="text-xs px-3.5 py-2.5 rounded-xl bg-error-soft text-error" role="alert">
              {error}
            </div>
          )}

          {strictStep2Open ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-400/45 bg-amber-500/10 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-200 font-bold text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Confirmar activación de Modo Estricto</span>
                </div>
                <ul className="text-xs text-amber-100/95 space-y-1.5 list-disc pl-4">
                  <li>
                    <strong>No podrás borrar ni alterar picks publicados</strong> en este Bankroll
                    después de la ventana de 3 minutos para errores de dedo.
                  </li>
                  <li>
                    Solo podrás registrar picks <strong>Pending</strong> antes del partido y luego
                    liquidar su resultado (<strong>Win / Loss / Push</strong>).
                  </li>
                  <li>
                    <strong>Esta acción es irreversible</strong> en este Bankroll. Los picks previos
                    quedarán separados bajo «Historial previo al Modo Estricto».
                  </li>
                </ul>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-ink-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictAck}
                  onChange={(e) => setStrictAck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0066ff]"
                />
                <span>
                  Entiendo que no podré editar ni borrar picks publicados en este Bankroll.
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setStrictStep2Open(false)}
                  className="bj-btn-secondary min-h-[44px] text-xs"
                >
                  Volver
                </button>
                <button
                  type="button"
                  disabled={busy || !strictAck}
                  onClick={() => void submitPublish(true)}
                  className="bj-btn-primary min-h-[44px] text-xs disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>{busy ? 'Activando...' : 'Activar Modo Estricto'}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Handle picker */}
              <div className="space-y-1.5">
                <label htmlFor="public-handle-input" className="block text-xs font-semibold text-muted">
                  Tu enlace público
                </label>
                <div className="flex items-center rounded-xl border border-rule bg-paper-2 overflow-hidden focus-within:border-accent">
                  <span className="px-3 text-xs font-mono text-faint select-none">
                    vaultkeeper.bet/b/
                  </span>
                  <input
                    id="public-handle-input"
                    type="text"
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value.toLowerCase())}
                    placeholder="tu-alias"
                    maxLength={24}
                    className="flex-1 bg-transparent py-2.5 pr-3 text-sm font-mono text-ink outline-none"
                  />
                </div>
                <p
                  aria-live="polite"
                  className={`text-[11px] min-h-[16px] ${
                    availability === 'available'
                      ? 'text-success'
                      : availability === 'taken' || availability === 'invalid'
                        ? 'text-error'
                        : 'text-muted'
                  }`}
                >
                  {availMsg}
                </p>
                {activeHandle && cleanHandle && cleanHandle !== activeHandle && (
                  <p className="text-[11px] text-amber-200">
                    Aviso: si cambias tu alias, el enlace anterior (/b/{activeHandle}) dejará de funcionar.
                  </p>
                )}
              </div>

              {/* Privacy toggle: Units-Only default */}
              <div className="rounded-2xl border border-rule bg-paper-2/70 p-3.5 space-y-3">
                <button
                  type="button"
                  onClick={() => setUnitsOnly((v) => !v)}
                  className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <EyeOff className="w-4 h-4 text-accent-hi shrink-0" aria-hidden="true" />
                    <span>
                      <strong className="block text-xs text-ink">
                        Solo Unidades y ROI (recomendado)
                      </strong>
                      <span className="block text-[11px] text-muted">
                        {unitsOnly
                          ? 'Oculta por completo montos en MXN/USD. Vista previa: +12.40u · +11.2% ROI'
                          : 'Mostrará montos reales de tus apuestas. Nunca mostramos correo ni notas.'}
                      </span>
                    </span>
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-pill text-[11px] font-bold ${
                      unitsOnly ? 'bg-accent text-white' : 'bg-card text-muted border border-rule'
                    }`}
                  >
                    {unitsOnly ? 'ACTIVO' : 'MONEDA'}
                  </span>
                </button>

                {unitsOnly && unitValue <= 0 && (
                  <div className="space-y-1 pt-2 border-t border-rule/60">
                    <label htmlFor="public-unit-val" className="block text-[11px] font-semibold text-amber-200">
                      Define cuánto vale 1 unidad (requerido para modo Solo Unidades)
                    </label>
                    <input
                      id="public-unit-val"
                      type="number"
                      min="1"
                      step="any"
                      value={customUnit}
                      onChange={(e) => setCustomUnit(e.target.value)}
                      placeholder="Ej. 500"
                      className="bj-input w-full text-sm"
                    />
                  </div>
                )}
              </div>

              {/* Strict Mode switch */}
              <div className="rounded-2xl border border-rule bg-paper-2/70 p-3.5">
                <button
                  type="button"
                  disabled={isStrictLocked || Boolean(bankroll.strictMode)}
                  onClick={() => setWantStrict((v) => !v)}
                  className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left cursor-pointer disabled:cursor-default"
                >
                  <span className="flex items-center gap-2.5">
                    <Lock className="w-4 h-4 text-accent-hi shrink-0" aria-hidden="true" />
                    <span>
                      <strong className="block text-xs text-ink">
                        Modo Estricto (sin borrado)
                      </strong>
                      <span className="block text-[11px] text-muted">
                        {isStrictLocked || bankroll.strictMode
                          ? 'Activo y bloqueado en servidor. Tus picks nuevos no se pueden borrar.'
                          : 'Bloquea edición/borrado en servidor tras 3 min para dar máxima credibilidad.'}
                      </span>
                    </span>
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-pill text-[11px] font-bold ${
                      wantStrict || isStrictLocked
                        ? 'bg-accent text-white'
                        : 'bg-card text-muted border border-rule'
                    }`}
                  >
                    {isStrictLocked || bankroll.strictMode
                      ? 'BLOQUEADO'
                      : wantStrict
                        ? 'SÍ'
                        : 'NO'}
                  </span>
                </button>
              </div>

              {/* Active management actions */}
              {isPublished && (
                <div className="rounded-2xl border border-success/35 bg-success-soft/20 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-success">● Enlace público activo</span>
                    <a
                      href={`/b/${activeHandle}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-accent-hi hover:underline font-semibold"
                    >
                      <span>Abrir página</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="bj-btn-secondary min-h-[44px] text-xs"
                    >
                      {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenRecapCard(activeHandle, isStrictLocked || Boolean(bankroll.strictMode))
                      }
                      className="bj-btn-secondary min-h-[44px] text-xs"
                    >
                      <Share2 className="w-4 h-4" aria-hidden="true" />
                      <span>Tarjeta Recap + QR</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Primary CTA row */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={busy || availability === 'taken' || availability === 'invalid' || !cleanHandle}
                  onClick={handlePrimarySubmit}
                  className="bj-btn-primary flex-1 min-h-[44px] text-xs disabled:opacity-50"
                >
                  <Globe className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {busy
                      ? 'Publicando...'
                      : isPublished
                        ? 'Guardar y actualizar enlace'
                        : 'Publicar mi Bankroll'}
                  </span>
                </button>

                {isPublished && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePause()}
                    className="bj-btn-secondary min-h-[44px] px-4 text-xs"
                  >
                    Pausar enlace
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
