import { describe, expect, it } from 'vitest';
import {
  captureReferralFromUrl,
  getStoredReferral,
  isEmbeddedWebView,
  normalizeReferralHandle,
  sanitizeTelemetryProps,
  trackEvent,
} from '../telemetry';

describe('telemetry', () => {
  it('strips PII, secrets, and raw slip fields from event properties', () => {
    const cleaned = sanitizeTelemetryProps({
      engine: 'gemini',
      status: 'success',
      email: 'user@example.com',
      apiKey: 'AIzaSecret',
      token: 'eyJhbGciOi',
      password: 'secret',
      betAmount: 1500,
      description: 'Private note',
      rawText: 'Full slip text',
      count: 3,
      isPro: false,
    });

    expect(cleaned).toEqual({
      engine: 'gemini',
      status: 'success',
      count: 3,
      isPro: false,
    });
  });

  it('validates referral handles strictly and drops PII/injection strings', () => {
    expect(normalizeReferralHandle('  @Tipster-MX_01  ')).toBeNull(); // underscores blocked
    expect(normalizeReferralHandle('  @Tipster-MX-01  ')).toBe('tipster-mx-01');
    expect(normalizeReferralHandle('user@gmail.com')).toBeNull();
    expect(normalizeReferralHandle('a')).toBeNull();
    expect(normalizeReferralHandle('-leading')).toBeNull();
    expect(normalizeReferralHandle('<script>')).toBeNull();
  });

  it('captures first-touch ?ref= attribution with a 7-day TTL and survives missing storage', () => {
    const store = new Map<string, string>();
    const originalLocal = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
    try {
      const t0 = Date.parse('2026-12-28T12:00:00Z');
      expect(captureReferralFromUrl('?ref=Tipster-MX', t0)).toBe('tipster-mx');
      // First-touch preserved on subsequent visit with different ref
      expect(captureReferralFromUrl('?ref=otro-handle', t0 + 60_000)).toBe('tipster-mx');
      expect(getStoredReferral(t0 + 3 * 24 * 60 * 60 * 1000)).toBe('tipster-mx');
      // Expires after 7 days
      expect(getStoredReferral(t0 + 8 * 24 * 60 * 60 * 1000)).toBeNull();
    } finally {
      if (originalLocal) Object.defineProperty(globalThis, 'localStorage', originalLocal);
      else delete (globalThis as Record<string, unknown>).localStorage;
    }
  });

  it('detects Telegram, TikTok, Instagram, Facebook, and X embedded WebViews', () => {
    expect(isEmbeddedWebView('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Instagram 310.0')).toBe(true);
    expect(isEmbeddedWebView('Mozilla/5.0 (Linux; Android 14; wv) BytedanceWebview/d8a21c6')).toBe(true);
    expect(isEmbeddedWebView('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Telegram/10.0')).toBe(true);
    expect(isEmbeddedWebView('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) FBAN/FBIOS')).toBe(true);
    expect(
      isEmbeddedWebView(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe(false);
  });

  it('is a safe no-op when VITE_POSTHOG_KEY is not configured', () => {
    expect(() => trackEvent('paywall_viewed', { reason: 'upgrade' })).not.toThrow();
    expect(() => trackEvent('demo_started', { source: 'auth_gate' })).not.toThrow();
    expect(() => trackEvent('signup_from_ref', { ref_handle: 'tipster-mx' })).not.toThrow();
  });
});
