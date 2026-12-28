export type AnalyticsEventName =
  | 'auth_signup_completed'
  | 'demo_started'
  | 'onboarding_completed'
  | 'bet_created'
  | 'ticket_scanned'
  | 'paywall_viewed'
  | 'checkout_started'
  | 'pro_activated'
  | 'share_card_exported';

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
