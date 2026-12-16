import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, EyeOff, Share2, X } from 'lucide-react';
import {
  buildShareCardModel,
  canvasToPngBlob,
  renderShareCardToCanvas,
  type ShareCardInput,
} from '../lib/shareCard';
import { trackEvent } from '../lib/telemetry';

interface ShareCardModalProps {
  input: ShareCardInput;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

export function ShareCardModal({ input, onClose, onNotify }: ShareCardModalProps) {
  const [hideMoney, setHideMoney] = useState(true);
  const [exporting, setExporting] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const model = useMemo(() => buildShareCardModel(input, hideMoney), [input, hideMoney]);

  useEffect(() => {
    if (canvasRef.current) {
      renderShareCardToCanvas(canvasRef.current, model);
    }
  }, [model]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function handleExport(mode: 'share' | 'download') {
    if (!canvasRef.current || exporting) return;
    setExporting(true);
    try {
      const blob = await canvasToPngBlob(canvasRef.current);
      const fileName =
        input.kind === 'calendar'
          ? `vaultkeeper-${input.year}-${input.monthLabel}.png`
          : `vaultkeeper-pick-${input.bet.betDate}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (
        mode === 'share' &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        try {
          await navigator.share({
            files: [file],
            title: 'VaultKeeper',
            text: 'Mi resumen en vaultkeeper.bet',
          });
          trackEvent('share_card_exported', {
            kind: input.kind,
            privacy: hideMoney ? 'units' : 'currency',
          });
          onNotify?.('Tarjeta compartida');
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
          // Fall back to direct download if Web Share rejects
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      trackEvent('share_card_exported', {
        kind: input.kind,
        privacy: hideMoney ? 'units' : 'currency',
      });
      onNotify?.('Imagen PNG descargada');
    } catch {
      onNotify?.('No se pudo generar la imagen PNG.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bj-backdrop p-0 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Compartir tarjeta de resultados"
      onClick={onClose}
    >
      <div
        className="bj-card-solid w-full max-w-md sm:my-auto rounded-b-none sm:rounded-3xl overflow-hidden nb-animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-rule bg-[#111f38]/80 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              Compartir resultado
            </h2>
            <p className="text-[11px] text-muted">
              Tarjeta lista para WhatsApp, X o Instagram Stories
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar compartir"
            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-paper-2 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <button
            type="button"
            onClick={() => setHideMoney((v) => !v)}
            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
              hideMoney
                ? 'bg-accent-soft/60 border-accent/40 text-accent-hi'
                : 'bg-paper-2 border-rule text-ink-2'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {hideMoney ? (
                <EyeOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {hideMoney
                  ? 'Modo privacidad activo (Unidades / ROI, sin $)'
                  : 'Mostrando montos reales ($)'}
              </span>
            </span>
            <span className="text-[11px] underline">Cambiar</span>
          </button>

          <div className="rounded-2xl overflow-hidden border border-rule bg-obsidian flex items-center justify-center">
            <canvas
              ref={canvasRef}
              className="w-full max-h-[420px] object-contain"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExport('download')}
              className="bj-btn-secondary text-xs"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{exporting ? 'Generando...' : 'Descargar PNG'}</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExport('share')}
              className="bj-btn-primary text-xs"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              <span>{exporting ? 'Generando...' : 'Compartir'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
