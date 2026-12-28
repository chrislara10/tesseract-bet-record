import type { RefData } from '../types/bet';
import { auth } from './firebase';
import { trackEvent } from './telemetry';
import { parseBetSlipText, type ParsedBetSlip } from './ocrParser';
import {
  DisposableEmailError, EmailVerificationRequiredError, InvalidSlipImageError,
  isCloudAiProxyConfigured, PaywallRequiredError, ScanRateLimitError,
  scanBetSlipViaProxy, scanBetSlipWithGemini,
} from './geminiScanner';

export async function scanTicket(
  file: File,
  refData: RefData,
  key: string,
  onProgress?: (pct: number, engine: 'gemini' | 'tesseract') => void,
): Promise<{ parsed: ParsedBetSlip; engine: 'gemini' | 'tesseract'; usedFallback: boolean }> {
  const MAX_SCAN_IMAGE_BYTES = 10 * 1024 * 1024;
  if (file.type && !file.type.startsWith('image/')) {
    throw new InvalidSlipImageError('Solo se admiten archivos de imagen (PNG, JPG, WebP).');
  }
  if (file.size > MAX_SCAN_IMAGE_BYTES) {
    throw new InvalidSlipImageError('La imagen excede el tamaño máximo permitido (10 MB).');
  }

  const activeKey = key.trim();
  const useCloudProxy = Boolean(isCloudAiProxyConfigured && auth?.currentUser);
  let aiFallbackTriggered = false;

  if (useCloudProxy) {
    onProgress?.(45, 'gemini');
    try {
      const token = await auth!.currentUser!.getIdToken();
      const parsed = await scanBetSlipViaProxy(file, token, refData);
      trackEvent('ticket_scanned', { engine: 'proxy', status: 'success' });
      return { parsed, engine: 'gemini', usedFallback: false };
    } catch (err) {
      if (
        err instanceof PaywallRequiredError ||
        err instanceof EmailVerificationRequiredError ||
        err instanceof DisposableEmailError ||
        err instanceof ScanRateLimitError ||
        err instanceof InvalidSlipImageError
      ) {
        throw err;
      }
      trackEvent('ticket_scanned', { engine: 'proxy', status: 'fallback_tesseract' });
      aiFallbackTriggered = true;
    }
  } else if (activeKey && !isCloudAiProxyConfigured) {
    onProgress?.(45, 'gemini');
    try {
      const parsed = await scanBetSlipWithGemini(file, activeKey, refData);
      trackEvent('ticket_scanned', { engine: 'byok', status: 'success' });
      return { parsed, engine: 'gemini', usedFallback: false };
    } catch (err) {
      if (err instanceof InvalidSlipImageError) throw err;
      trackEvent('ticket_scanned', { engine: 'byok', status: 'fallback_tesseract' });
      aiFallbackTriggered = true;
    }
  }

  onProgress?.(20, 'tesseract');
  const tempUrl = URL.createObjectURL(file);
  let timer: number | undefined;
  try {
    const { recognize } = await import('tesseract.js');
    const timeoutPromise = new Promise<never>((_, reject) =>
      timer = window.setTimeout(() => reject(new Error('Tiempo de espera agotado en OCR local')), 35000),
    );
    const res = await Promise.race([
      recognize(tempUrl, 'eng+spa', {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            onProgress?.(Math.max(20, Math.round(m.progress * 100)), 'tesseract');
          }
        },
      }),
      timeoutPromise,
    ]);
    const parsed = parseBetSlipText(res.data.text || '', refData);
    trackEvent('ticket_scanned', { engine: 'tesseract', status: 'success' });
    return { parsed, engine: 'tesseract', usedFallback: aiFallbackTriggered };
  } finally {
    window.clearTimeout(timer);
    URL.revokeObjectURL(tempUrl);
  }
}
