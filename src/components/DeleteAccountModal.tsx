import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { auth } from '../lib/firebase';

interface DeleteAccountModalProps {
  userEmail?: string | null;
  onDeleted: () => void;
  onClose: () => void;
}

const LOCAL_CLEANUP_KEYS = [
  'sportsbookscout_bet_tracker_v1',
  'bettracker.preferred_sportsbook',
  'bettracker.bankroll_prefs',
  'bettracker.gemini_api_key',
];

export function DeleteAccountModal({
  userEmail,
  onDeleted,
  onClose,
}: DeleteAccountModalProps) {
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const functionsUrl = (import.meta.env.VITE_FUNCTIONS_URL as string | undefined)?.trim();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !loading) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, loading]);

  const canConfirm = confirmText.trim().toUpperCase() === 'ELIMINAR' && !loading;

  async function handleDelete() {
    if (!canConfirm) return;
    if (!functionsUrl || !auth?.currentUser) {
      setError(
        'La eliminación automática requiere Cloud Functions desplegadas. Mientras tanto puedes vaciar tus apuestas en Datos y escribir a soporte@vaultkeeper.bet para borrar tu cuenta.',
      );
      return;
    }

    setError('');
    setLoading(true);
    try {
      const token = await auth.currentUser.getIdToken(true);
      const res = await fetch(`${functionsUrl.replace(/\/$/, '')}/deleteMyAccount`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const payload = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok || !payload.deleted) {
        throw new Error(payload.error || 'No se pudo eliminar tu cuenta.');
      }

      try {
        for (const k of LOCAL_CLEANUP_KEYS) localStorage.removeItem(k);
      } catch {
        // ignore storage errors
      }
      await signOut(auth).catch(() => undefined);
      onDeleted();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al intentar eliminar tu cuenta. Intenta de nuevo.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bj-backdrop p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Eliminar cuenta"
      onClick={() => !loading && onClose()}
    >
      <div
        className="bj-card-solid w-full max-w-md rounded-b-none sm:rounded-3xl overflow-hidden nb-animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-rule bg-error-soft/35 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-error">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-bold">Eliminar mi cuenta</h2>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-paper-2 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <p className="text-ink-2 leading-relaxed">
            Esta acción es <strong>permanente e irreversible</strong>. Se borrarán todas tus
            apuestas, bankrolls, movimientos de caja y acceso para{' '}
            <strong className="text-ink">{userEmail || 'tu cuenta'}</strong>, y se cancelará
            cualquier suscripción PRO activa en Stripe.
          </p>

          <div className="space-y-1.5">
            <label htmlFor="delete-confirm-input" className="block font-semibold text-muted">
              Escribe <span className="text-error font-bold">ELIMINAR</span> para confirmar
            </label>
            <input
              id="delete-confirm-input"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="ELIMINAR"
              disabled={loading}
              className="bj-input w-full uppercase"
            />
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-error-soft text-error leading-relaxed">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="bj-btn-secondary text-xs"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={() => void handleDelete()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-error text-white text-xs font-semibold hover:brightness-110 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{loading ? 'Eliminando...' : 'Eliminar cuenta definitivamente'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
