import { describe, expect, it } from 'vitest';
import { sanitizeTelemetryProps, trackEvent } from '../telemetry';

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

  it('is a safe no-op when VITE_POSTHOG_KEY is not configured', () => {
    expect(() => trackEvent('paywall_viewed', { reason: 'upgrade' })).not.toThrow();
    expect(() => trackEvent('demo_started', { source: 'auth_gate' })).not.toThrow();
  });
});
