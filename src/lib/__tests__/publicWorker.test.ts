import { describe, expect, it, vi } from 'vitest';
import {
  escapeHtmlAttr,
  handlePublicBankrollRequest,
  isBotUserAgent,
  safeJsonLd,
  type WorkerCacheLike,
} from '../../../worker/index';

function encodeFsValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeFsValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

function makeFirestoreDocResponse(doc: Record<string, unknown>, status = 200): Response {
  const encoded = encodeFsValue(doc) as { mapValue: { fields: Record<string, unknown> } };
  return new Response(JSON.stringify({ fields: encoded.mapValue.fields }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createMemoryCache(): WorkerCacheLike {
  const map = new Map<string, Response>();
  return {
    match: async (req) => {
      const key = typeof req === 'string' ? req : req.url;
      return map.get(key)?.clone();
    },
    put: async (req, res) => {
      const key = typeof req === 'string' ? req : req.url;
      map.set(key, res.clone());
    },
  };
}

const sampleSnapshot = {
  status: 'active',
  handle: 'tipster-mx',
  displayName: 'Carlos MX',
  bankrollName: 'NBA Principal',
  strictMode: true,
  strictLockedAt: '2026-12-28T00:00:00Z',
  unitsOnly: true,
  updatedAt: '2026-12-30T12:00:00Z',
  latestBetDate: '2026-12-30',
  winStreak: 4,
  preStrictCount: 0,
  strictPicksCount: 2,
  summary: {
    allTime: {
      totalBets: 2,
      settledBets: 2,
      wins: 2,
      losses: 0,
      pushes: 0,
      pending: 0,
      roi: 0.185,
      winRate: 1,
      avgClv: 0.032,
      aiScannedCount: 1,
      netUnits: 3.7,
    },
    last30Days: {
      totalBets: 2,
      settledBets: 2,
      wins: 2,
      losses: 0,
      pushes: 0,
      pending: 0,
      roi: 0.185,
      winRate: 1,
      avgClv: 0.032,
      aiScannedCount: 1,
      netUnits: 3.7,
    },
    last7Days: {
      totalBets: 2,
      settledBets: 2,
      wins: 2,
      losses: 0,
      pushes: 0,
      pending: 0,
      roi: 0.185,
      winRate: 1,
      avgClv: 0.032,
      aiScannedCount: 1,
      netUnits: 3.7,
    },
  },
  equityCurve: [{ date: '2026-12-30', value: 3.7 }],
  monthlyCalendar: [{ date: '2026-12-30', value: 3.7, count: 2 }],
  recentPicks: [
    {
      id: 'b1',
      betDate: '2026-12-30',
      sportsbook: 'Caliente',
      league: 'NBA',
      betType: 'Spread',
      betCategory: 'Straight',
      team: 'Boston Celtics -4.5',
      odds: -110,
      result: 'Win',
      isFreebet: false,
      aiVerified: true,
      postStrict: true,
      stakeUnits: 2,
      profitUnits: 1.82,
    },
  ],
};

describe('Cloudflare Worker /b/{handle} SSR', () => {
  it('renders valid public bankroll with dynamic OG, CTA ?ref=, security headers, and honest badges', async () => {
    const fetchMock = vi.fn(async () => makeFirestoreDocResponse(sampleSnapshot));
    const res = await handlePublicBankrollRequest(
      new Request('https://vaultkeeper.bet/b/tipster-mx'),
      {},
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch, cache: createMemoryCache() },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=120');

    const html = await res.text();
    expect(html).toContain('@tipster-mx · +18.5% ROI (+3.70u)');
    expect(html).toContain('href="/?ref=tipster-mx#registro"');
    expect(html).toContain('Modo Estricto · Sin borrado');
    expect(html).toContain('Escaneado con IA');
  });

  it('escapes stored XSS payloads in HTML attributes and JSON-LD', async () => {
    const xssPayload = '"><script>alert(1)</script></script><img src=x onerror=alert(2)>';
    const xssSnap = {
      ...sampleSnapshot,
      bankrollName: xssPayload,
      displayName: xssPayload,
      recentPicks: [{ ...sampleSnapshot.recentPicks[0], team: xssPayload }],
    };

    expect(escapeHtmlAttr(xssPayload)).not.toContain('<script>');
    expect(safeJsonLd({ a: '</script><script>' })).not.toContain('</script>');

    const fetchMock = vi.fn(async () => makeFirestoreDocResponse(xssSnap));
    const res = await handlePublicBankrollRequest(
      new Request('https://vaultkeeper.bet/b/tipster-mx'),
      {},
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch, cache: null },
    );
    const html = await res.text();
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x');
  });

  it('rejects invalid handles with HTTP 404 before touching Firestore', async () => {
    const fetchMock = vi.fn();
    const res = await handlePublicBankrollRequest(
      new Request('https://vaultkeeper.bet/b/bad--handle'),
      {},
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch, cache: null },
    );
    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('renders private/revoked bankroll with noindex and zero metrics', async () => {
    const fetchMock = vi.fn(async () =>
      makeFirestoreDocResponse({ status: 'private', handle: 'tipster-mx', updatedAt: '2026-12-30T12:00:00Z' }),
    );
    const res = await handlePublicBankrollRequest(
      new Request('https://vaultkeeper.bet/b/tipster-mx'),
      {},
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch, cache: null },
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('noindex,nofollow');
    expect(html).toContain('Este Bankroll ahora es privado');
  });

  it('normalizes cache key stripping ?fbclid and ?utm_* so viral spikes hit Firestore only once', async () => {
    const cache = createMemoryCache();
    const fetchMock = vi.fn(async () => makeFirestoreDocResponse(sampleSnapshot));

    const r1 = await handlePublicBankrollRequest(
      new Request('https://vaultkeeper.bet/b/tipster-mx?fbclid=abc123'),
      {},
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch, cache },
    );
    const r2 = await handlePublicBankrollRequest(
      new Request('https://vaultkeeper.bet/b/tipster-mx?utm_source=telegram&ref=tg'),
      {},
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch, cache },
    );

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never caches upstream 5xx errors and returns 503 no-store', async () => {
    const cache = createMemoryCache();
    const fetchMock = vi.fn(async () => new Response('Internal Error', { status: 500 }));

    const res = await handlePublicBankrollRequest(
      new Request('https://vaultkeeper.bet/b/tipster-mx'),
      {},
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch, cache },
    );
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('filters unfurl bots from PostHog analytics while counting real browsers', async () => {
    expect(isBotUserAgent('TelegramBot (like TwitterBot)')).toBe(true);
    expect(isBotUserAgent('WhatsApp/2.24')).toBe(true);
    expect(isBotUserAgent('Twitterbot/1.0')).toBe(true);
    expect(isBotUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15')).toBe(false);

    const posthogCalls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('posthog')) {
        posthogCalls.push(url);
        return new Response('ok', { status: 200 });
      }
      return makeFirestoreDocResponse(sampleSnapshot);
    });

    const waitList: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waitList.push(p) };
    const cache = createMemoryCache();

    // Bot request -> 0 PostHog calls
    await handlePublicBankrollRequest(
      new Request('https://vaultkeeper.bet/b/tipster-mx', {
        headers: { 'User-Agent': 'TelegramBot (like TwitterBot)' },
      }),
      { POSTHOG_KEY: 'phc_test' },
      ctx,
      { fetchImpl: fetchMock as unknown as typeof fetch, cache },
    );
    await Promise.all(waitList);
    expect(posthogCalls).toHaveLength(0);

    // Real mobile Safari request -> 1 PostHog call
    await handlePublicBankrollRequest(
      new Request('https://vaultkeeper.bet/b/tipster-mx', {
        headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile Safari/604.1' },
      }),
      { POSTHOG_KEY: 'phc_test' },
      ctx,
      { fetchImpl: fetchMock as unknown as typeof fetch, cache },
    );
    await Promise.all(waitList);
    expect(posthogCalls).toHaveLength(1);
  });
});
