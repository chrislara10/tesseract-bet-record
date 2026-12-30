export type AnalyticsEventName =
  | 'auth_signup_completed'
  | 'demo_started'
  | 'onboarding_completed'
  | 'bet_created'
  | 'ticket_scanned'
  | 'paywall_viewed'
  | 'checkout_started'
  | 'pro_activated'
  | 'share_card_exported'
  | 'public_bankroll_viewed'
  | 'signup_from_ref'
  | 'first_scan_completed'
  | 'week2_retained'
  | 'pro_converted';

export type TelemetryProps = Record<string, string | number | boolean | null | undefined>;

const FORBIDDEN_KEYS = new Set([
  'email',
  'apikey',
  'token',
  'password',
  'betamount',
  'description',
  'rawtext',
  'stripecustomerid',
  'displayname',
]);

const ANON_ID_STORAGE_KEY = 'vaultkeeper.anon_id';
const REF_STORAGE_KEY = 'vaultkeeper.ref_attribution';
const REF_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const REFERRAL_HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,22}[a-z0-9])$/;

const EMBEDDED_WEBVIEW_UA_REGEX =
  /Telegram|Instagram|FBAN|FBAV|FB_IAB|BytedanceWebview|TikTok|Musical_ly|Twitter|Line\/|Snapchat|MicroMessenger|\bwv\)/i;

export function isEmbeddedWebView(userAgent?: string): boolean {
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent
        : '';
  if (!ua) return false;
  return EMBEDDED_WEBVIEW_UA_REGEX.test(ua);
}

/**
 * Validates and normalizes a public handle / referral code to prevent PII or injection in telemetry.
 */
export function normalizeReferralHandle(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase().replace(/^@+/, '');
  if (!REFERRAL_HANDLE_REGEX.test(clean)) return null;
  return clean;
}

interface StoredReferral {
  handle: string;
  capturedAt: number;
}

function readStoredReferralFrom(storage: Storage | undefined, nowMs: number): string | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(REF_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredReferral>;
    const handle = normalizeReferralHandle(parsed.handle);
    const capturedAt = typeof parsed.capturedAt === 'number' ? parsed.capturedAt : 0;
    if (!handle || !capturedAt || nowMs - capturedAt > REF_TTL_MS) {
      storage.removeItem(REF_STORAGE_KEY);
      return null;
    }
    return handle;
  } catch {
    return null;
  }
}

function writeStoredReferral(handle: string, nowMs: number): void {
  const payload = JSON.stringify({ handle, capturedAt: nowMs });
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(REF_STORAGE_KEY, payload);
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(REF_STORAGE_KEY, payload);
  } catch {
    // ignore storage errors
  }
}

/**
 * Captures first-touch `?ref={handle}` from the current URL (7-day window) and returns the active referral handle.
 */
export function captureReferralFromUrl(search?: string, nowMs = Date.now()): string | null {
  const existing = getStoredReferral(nowMs);
  const query =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  if (!query) return existing;

  try {
    const params = new URLSearchParams(query);
    const candidate = normalizeReferralHandle(params.get('ref'));
    if (!candidate) return existing;
    if (!existing) {
      writeStoredReferral(candidate, nowMs);
      return candidate;
    }
    return existing;
  } catch {
    return existing;
  }
}

/**
 * Reads the persisted first-touch referral handle if still within the 7-day attribution window.
 */
export function getStoredReferral(nowMs = Date.now()): string | null {
  try {
    const fromLocal =
      typeof localStorage !== 'undefined' ? readStoredReferralFrom(localStorage, nowMs) : null;
    if (fromLocal) return fromLocal;
  } catch {
    // ignore SecurityError on localStorage getter
  }
  try {
    return typeof sessionStorage !== 'undefined'
      ? readStoredReferralFrom(sessionStorage, nowMs)
      : null;
  } catch {
    return null;
  }
}

/**
 * Strips any accidental PII or sensitive payload fields before telemetry leaves the browser.
 */
export function sanitizeTelemetryProps(
  props?: TelemetryProps,
): Record<string, string | number | boolean> {
  if (!props) return {};
  const clean: Record<string, string | number | boolean> = {};
  for (const [rawKey, value] of Object.entries(props)) {
    const key = rawKey.trim();
    if (!key || FORBIDDEN_KEYS.has(key.toLowerCase())) continue;
    if (typeof value === 'string') {
      const trimmed = value.trim().slice(0, 80);
      if (trimmed) clean[key] = trimmed;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value;
    } else if (typeof value === 'boolean') {
      clean[key] = value;
    }
  }
  return clean;
}

function getOrCreateAnonId(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(ANON_ID_STORAGE_KEY)?.trim();
      if (existing) return existing;
      const generated =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `vk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(ANON_ID_STORAGE_KEY, generated);
      return generated;
    }
  } catch {
    // ignore storage errors
  }
  return 'vk-anon';
}

function getTelemetryConfig(): { apiKey: string; host: string } {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const apiKey = (env.VITE_POSTHOG_KEY ?? '').trim();
  const host = (env.VITE_POSTHOG_HOST ?? 'https://us.i.posthog.com').trim().replace(/\/$/, '');
  return { apiKey, host };
}

/**
 * Sends a lightweight, PII-free product funnel event. No-op ($0) when VITE_POSTHOG_KEY is unset.
 */
export function trackEvent(event: AnalyticsEventName, props?: TelemetryProps): void {
  try {
    const { apiKey, host } = getTelemetryConfig();
    if (!apiKey || typeof fetch !== 'function') return;

    const payload = {
      api_key: apiKey,
      event,
      distinct_id: getOrCreateAnonId(),
      properties: sanitizeTelemetryProps(props),
      timestamp: new Date().toISOString(),
    };

    void fetch(`${host}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Never impact UX when analytics endpoint is blocked or offline
    });
  } catch {
    // Ignore telemetry failures completely
  }
}
