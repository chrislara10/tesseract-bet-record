import { afterEach, describe, expect, it, vi } from 'vitest';
import seedData from '../../data/seedData.json';
import type { AppState, RefData } from '../../types/bet';
import {
  getGeminiApiKey,
  setGeminiApiKey,
  DisposableEmailError,
  EmailVerificationRequiredError,
  normalizeGeminiResponse,
  PaywallRequiredError,
  scanBetSlipViaProxy,
  ScanRateLimitError,
} from '../geminiScanner';

vi.mock('../firebase', () => ({ FUNCTIONS_BASE_URL: 'https://example.invalid' }));

it('never persists a personal Gemini key', () => {
  const setItem = vi.fn();
  vi.stubGlobal('localStorage', { setItem, removeItem: vi.fn(), getItem: () => 'legacy' });
  try {
    setGeminiApiKey(' temporary ');
    expect(getGeminiApiKey()).toBe('temporary');
    expect(setItem).not.toHaveBeenCalled();
  } finally {
    setGeminiApiKey('');
    vi.unstubAllGlobals();
  }
});

const seed = seedData as AppState;
const userRef: RefData = {
  ...seed.ref,
  sportsbooks: [
    { name: 'PlayDoIt', startingBalance: 1000 },
    { name: 'Caliente', startingBalance: 500 },
  ],
};

describe('geminiScanner — proxy error resilience & response normalization', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('handles non-JSON 504 gateway timeout cleanly without SyntaxError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 504,
        text: async () => 'upstream request timeout',
      }),
    );

    const dummyFile = new File([new Uint8Array([137, 80, 78, 71])], 'slip.png', {
      type: 'image/png',
    });

    await expect(scanBetSlipViaProxy(dummyFile, 'fake-token', userRef)).rejects.toThrow(
      /tiempo de espera|alta demanda|504/i,
    );
  });

  it('throws PaywallRequiredError on HTTP 402', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 402,
        text: async () => JSON.stringify({ code: 'PAYWALL_REQUIRED', error: 'Límite alcanzado' }),
      }),
    );

    const dummyFile = new File([new Uint8Array([137, 80, 78, 71])], 'slip.png', {
      type: 'image/png',
    });

    await expect(scanBetSlipViaProxy(dummyFile, 'fake-token', userRef)).rejects.toBeInstanceOf(
      PaywallRequiredError,
    );
  });

  it('throws typed anti-abuse errors on 403 email verification, 403 disposable email, and 429 rate limits (preventing OCR bypass)', async () => {
    const dummyFile = new File([new Uint8Array([137, 80, 78, 71])], 'slip.png', {
      type: 'image/png',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: async () =>
          JSON.stringify({
            code: 'EMAIL_VERIFICATION_REQUIRED',
            error: 'Verifica tu correo electrónico.',
          }),
      }),
    );
    await expect(scanBetSlipViaProxy(dummyFile, 'fake-token', userRef)).rejects.toBeInstanceOf(
      EmailVerificationRequiredError,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: async () =>
          JSON.stringify({
            code: 'DISPOSABLE_EMAIL_NOT_ALLOWED',
            error: 'Correo temporal no permitido.',
          }),
      }),
    );
    await expect(scanBetSlipViaProxy(dummyFile, 'fake-token', userRef)).rejects.toBeInstanceOf(
      DisposableEmailError,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () =>
          JSON.stringify({
            code: 'FAIR_USE_LIMIT_REACHED',
            error: 'Tope mensual alcanzado.',
          }),
      }),
    );
    await expect(scanBetSlipViaProxy(dummyFile, 'fake-token', userRef)).rejects.toMatchObject({
      name: ScanRateLimitError.name,
      code: 'FAIR_USE_LIMIT_REACHED',
    });
  });

  it('canonicalizes PLAYDOIT casing, NCAAB->NCAAM league, short DD/MM dates, and Push status', () => {
    const aiPayload = JSON.stringify({
      sportsbook: 'PLAYDOIT',
      league: 'NCAAB',
      betType: 'Spread',
      betCategory: 'Straight',
      isSgp: false,
      team: "St. John's Red Storm",
      betAmount: 15,
      odds: -115,
      spread: -11,
      result: 'Push',
      betDate: '19/12',
      legs: [],
    });

    const parsed = normalizeGeminiResponse(aiPayload, userRef);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.league).toBe('NCAAM');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.betType).toBe('Spread');
    expect(parsed.spread).toBe(-11);
    expect(parsed.betAmount).toBe(15);
    expect(parsed.odds).toBe(-115);
    expect(parsed.result).toBe('Push');
    expect(parsed.betDate).toBe('2026-12-19');
    expect(parsed.legs).toHaveLength(0);
  });

  it('normalizes 4-leg PlayDoIt SGP, deduplicates legs, and caps team title to <= 100 chars for Firestore', () => {
    const longMatchup =
      'Club Deportivo Universidad Nacional Autónoma vs. Asociación Atlética Argentinos Juniors';
    const aiPayload = JSON.stringify({
      sportsbook: 'playdoit.mx',
      league: 'NFL',
      betType: 'Prop',
      betCategory: 'Parlay',
      isSgp: true,
      team: `${longMatchup} — Same Game Parlay Especial de Domingo por la Noche (4 selecciones)`,
      betAmount: 15,
      odds: 230,
      result: 'Loss',
      betDate: '2026-12-19',
      legs: [
        {
          matchup: 'CHI Bears @ BUF Bills',
          selection: 'Josh Allen (BUF) - TD en cualquier momento · Más de 0.5',
          result: 'Loss',
        },
        {
          matchup: 'CHI Bears @ BUF Bills',
          selection: 'Josh Allen (BUF) - TD en cualquier momento · Más de 0.5',
          result: 'Loss',
        },
        {
          matchup: 'CHI Bears @ BUF Bills',
          selection: 'James Cook (BUF) - Yardas por tierra · Más de 79.5',
          result: 'Win',
        },
        {
          matchup: 'CHI Bears @ BUF Bills',
          selection: 'Rome Odunze (CHI) - Yardas de recepción · Más de 39.5',
          result: 'Win',
        },
        {
          matchup: 'CHI Bears @ BUF Bills',
          selection: 'Luther Burden (CHI) - Yardas de recepción · Más de 29.5',
          result: 'Win',
        },
      ],
    });

    const parsed = normalizeGeminiResponse(aiPayload, userRef);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(true);
    expect(parsed.legs).toHaveLength(4);
    expect(parsed.team!.length).toBeLessThanOrEqual(100);
    expect(parsed.description).toContain('1) Josh Allen');
    expect(parsed.description).toContain('4) Luther Burden');
  });
});
