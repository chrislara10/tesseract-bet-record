import {
  PUBLIC_HANDLE_REGEX,
  type PublicBankrollSnapshot,
  type PublicBucketSummary,
  type PublicCalendarDay,
  type PublicCurvePoint,
  type PublicPick,
} from '../functions/src/shared/publicBankrollProjection';

export interface WorkerAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerEnv {
  ASSETS?: WorkerAssetsBinding;
  FIREBASE_PROJECT_ID?: string;
  POSTHOG_KEY?: string;
  POSTHOG_HOST?: string;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

export interface WorkerCacheLike {
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
}

export interface WorkerDeps {
  fetchImpl?: typeof fetch;
  cache?: WorkerCacheLike | null;
}

const ORIGIN = 'https://vaultkeeper.bet';
const DEFAULT_FIREBASE_PROJECT_ID = 'vaultkeeperbet';
const UPSTREAM_TIMEOUT_MS = 5_000;

export const BOT_UA_REGEX =
  /TelegramBot|WhatsApp|Twitterbot|facebookexternalhit|Facebot|Slackbot|Discordbot|LinkedInBot|Pinterest|Googlebot|Bingbot|Applebot|bot|crawler|spider|preview/i;

export function isBotUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return false;
  return BOT_UA_REGEX.test(ua);
}

/**
 * Full HTML text + attribute escaping (`&`, `<`, `>`, `"`, `'`) to prevent stored XSS on `/b/{handle}`.
 */
export function escapeHtmlAttr(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safe JSON-LD serializer preventing `</script>` breakout via Unicode escapes.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline' 'self'; script-src 'self'; font-src 'self' data:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function makeHtmlResponse(
  html: string,
  status: number,
  cacheControl: string,
): Response {
  return new Response(html, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      'Cache-Control': cacheControl,
    },
  });
}

// Minimal recursive decoder for Firestore REST API document fields
type FirestoreRestValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
  arrayValue?: { values?: FirestoreRestValue[] };
};

export function decodeFirestoreValue(v: FirestoreRestValue | undefined): unknown {
  if (!v) return null;
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return v.stringValue ?? '';
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue ?? '';
  if ('arrayValue' in v) {
    return (v.arrayValue?.values ?? []).map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in v) {
    const out: Record<string, unknown> = {};
    const fields = v.mapValue?.fields ?? {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(fv);
    }
    return out;
  }
  return null;
}

function currencySymbol(code?: string): string {
  if (code === 'EUR') return '€';
  if (code === 'USD') return 'US$';
  return '$';
}

function fmtSigned(val: number, suffix: string, prefix = ''): string {
  const abs = Math.abs(val).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (val > 0) return `+${prefix}${abs}${suffix}`;
  if (val < 0) return `-${prefix}${abs}${suffix}`;
  return `${prefix}${abs}${suffix}`;
}

function fmtPct(ratio: number | null | undefined, signed = false): string {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  const val = (ratio * 100).toFixed(1);
  return signed && ratio > 0 ? `+${val}%` : `${val}%`;
}

function fmtOdds(odds: number): string {
  return odds > 0 ? `+${odds}` : `${odds}`;
}

function fmtShortDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso.slice(0, 10);
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const idx = Number(m[2]) - 1;
  return `${Number(m[3])} ${months[idx] ?? m[2]} ${m[1]}`;
}

const SHARED_CSS = `
:root{--bg:#071020;--panel:#0e1b31;--tile:#12223d;--rule:rgba(255,255,255,.12);--ink:#f1f5f9;--muted:#9fb2ca;--accent:#3b82f6;--accent-hi:#93c5fd;--ok:#4ade80;--bad:#ff7452;--warn:#fde68a}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(circle at 12% 0%,rgba(0,82,204,.28),transparent 42%),linear-gradient(160deg,#071020,#0a1628 55%,#101e36);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.5;min-height:100vh}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.wrap{max-width:760px;margin:0 auto;padding:0 16px 88px}
.topbar{height:56px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--rule);gap:12px}
.brand{display:inline-flex;align-items:center;gap:10px;color:var(--ink);text-decoration:none;font-weight:700;font-size:17px}
.brand-badge{width:32px;height:32px;border-radius:10px;background:linear-gradient(135deg,#0052cc,#6554c0);display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;color:#fff}
.cta-pill{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border-radius:999px;background:linear-gradient(135deg,#0052cc,#0066ff);color:#fff;text-decoration:none;font-weight:700;font-size:13px;white-space:nowrap}
.card{background:rgba(14,27,49,.92);border:1px solid var(--rule);border-radius:20px;padding:18px;margin-top:16px}
.header{margin-top:18px}
h1{margin:0;font-size:24px;line-height:1.2;letter-spacing:-.02em}
.handle{color:var(--accent-hi);font-size:13px;font-weight:700}
.badges{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.badge{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid var(--rule);background:rgba(255,255,255,.04);color:var(--ink)}
.badge-strict{background:rgba(0,102,255,.2);border-color:rgba(147,197,253,.45);color:#bfdbfe}
.badge-ai{background:rgba(74,222,128,.14);border-color:rgba(74,222,128,.35);color:#86efac}
.kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:16px}
.kpi{background:var(--tile);border:1px solid var(--rule);border-radius:16px;padding:14px}
.kpi-label{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:700}
.kpi-val{font-size:22px;font-weight:800;margin-top:4px}
.kpi-sub{font-size:12px;color:var(--muted);margin-top:2px}
.pos{color:var(--ok)}.neg{color:var(--bad)}.neu{color:var(--ink)}
.cal-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin-top:10px}
.cal-cell{min-height:42px;border-radius:10px;padding:5px 4px;text-align:center;border:1px solid var(--rule);background:rgba(255,255,255,.03);font-size:11px}
.cal-pos{background:rgba(74,222,128,.14);border-color:rgba(74,222,128,.32);color:#bbf7d0}
.cal-neg{background:rgba(255,116,82,.14);border-color:rgba(255,116,82,.32);color:#fecaca}
.pick{background:var(--tile);border:1px solid var(--rule);border-radius:16px;padding:14px;margin-top:10px}
.pick-top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--muted)}
.pick-team{font-weight:700;font-size:15px;margin:6px 0}
.pick-meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:13px;align-items:center}
.status{padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700}
.st-Win{background:rgba(74,222,128,.18);color:#86efac}
.st-Loss{background:rgba(255,116,82,.18);color:#fca5a5}
.st-Push{background:rgba(148,163,184,.18);color:#e2e8f0}
.st-Pending{background:rgba(250,204,21,.16);color:#fde68a}
.note{font-size:12px;color:var(--muted);margin-top:10px}
.divider{margin:16px 0 8px;font-size:12px;color:var(--muted);border-top:1px dashed var(--rule);padding-top:10px}
.sticky{position:fixed;left:0;right:0;bottom:0;background:rgba(7,16,32,.95);backdrop-filter:blur(10px);border-top:1px solid var(--rule);padding:10px 16px max(10px,env(safe-area-inset-bottom));display:flex;align-items:center;justify-content:space-between;gap:12px}
.sticky p{margin:0;font-size:12px;color:var(--ink)}
footer{margin-top:28px;font-size:12px;color:var(--muted);text-align:center}
@media(min-width:640px){.kpis{grid-template-columns:repeat(4,minmax(0,1fr))}}
`;

function renderShell(opts: {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  body: string;
  jsonLd?: unknown;
  refHandle?: string;
}): string {
  const ctaHref = opts.refHandle
    ? `/?ref=${encodeURIComponent(opts.refHandle)}#registro`
    : '/#registro';
  const jsonLdTag = opts.jsonLd
    ? `<script type="application/ld+json">${safeJsonLd(opts.jsonLd)}</script>`
    : '';

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtmlAttr(opts.title)}</title>
<meta name="description" content="${escapeHtmlAttr(opts.description)}">
<meta name="robots" content="${escapeHtmlAttr(opts.robots)}">
<link rel="canonical" href="${escapeHtmlAttr(opts.canonicalUrl)}">
<link rel="icon" href="/icon.svg">
<meta property="og:site_name" content="VaultKeeper">
<meta property="og:locale" content="es_MX">
<meta property="og:type" content="website">
<meta property="og:url" content="${escapeHtmlAttr(opts.canonicalUrl)}">
<meta property="og:title" content="${escapeHtmlAttr(opts.title)}">
<meta property="og:description" content="${escapeHtmlAttr(opts.description)}">
<meta property="og:image" content="${ORIGIN}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtmlAttr(opts.title)}">
<meta name="twitter:description" content="${escapeHtmlAttr(opts.description)}">
<meta name="twitter:image" content="${ORIGIN}/og-image.png">
${jsonLdTag}
<style>${SHARED_CSS}</style>
</head>
<body>
<div class="wrap">
  <header class="topbar">
    <a class="brand" href="/">
      <span class="brand-badge">VK</span>
      <span>VaultKeeper</span>
    </a>
    <a class="cta-pill" href="${escapeHtmlAttr(ctaHref)}">Crear mi Bankroll</a>
  </header>
  <main>${opts.body}</main>
  <footer>
    VaultKeeper · +18 · Herramienta de registro estadístico y control de Bankroll. No somos casa de apuestas ni garantizamos ganancias.
  </footer>
</div>
<div class="sticky">
  <p><strong>¿Llevas tu Bankroll en Excel?</strong> Escanea boletos con IA en 5s.</p>
  <a class="cta-pill" href="${escapeHtmlAttr(ctaHref)}">Crear gratis</a>
</div>
</body>
</html>`;
}

function renderNotFoundPage(rawHandle: string): string {
  const clean = rawHandle.trim().toLowerCase().replace(/^@+/, '');
  const validCandidate = PUBLIC_HANDLE_REGEX.test(clean) ? clean : '';
  const ctaText = validCandidate ? `Reclamar @${validCandidate} gratis` : 'Crear mi Bankroll gratis';
  return renderShell({
    title: 'Bankroll no encontrado | VaultKeeper',
    description: 'Este Bankroll público no existe en VaultKeeper.',
    canonicalUrl: `${ORIGIN}/`,
    robots: 'noindex,nofollow',
    body: `<section class="card" style="text-align:center;padding:32px 20px">
      <h1>Este Bankroll no existe</h1>
      <p class="note">El enlace solicitado no corresponde a ningún Bankroll público activo.</p>
      <div style="margin-top:20px"><a class="cta-pill" href="/#registro">${escapeHtmlAttr(ctaText)}</a></div>
    </section>`,
  });
}

function renderPrivatePage(handle: string): string {
  return renderShell({
    title: `@${handle} es privado | VaultKeeper`,
    description: 'Este Bankroll ahora es privado en VaultKeeper.',
    canonicalUrl: `${ORIGIN}/b/${handle}`,
    robots: 'noindex,nofollow',
    body: `<section class="card" style="text-align:center;padding:32px 20px">
      <div class="handle mono">@${escapeHtmlAttr(handle)}</div>
      <h1 style="margin-top:8px">Este Bankroll ahora es privado</h1>
      <p class="note">Su autor pausó la vista pública temporalmente. Sus estadísticas no están disponibles.</p>
      <div style="margin-top:20px"><a class="cta-pill" href="/#registro">Crea tu propio Bankroll público gratis</a></div>
    </section>`,
  });
}

function renderErrorRetryPage(handle: string): string {
  return renderShell({
    title: 'No disponible temporalmente | VaultKeeper',
    description: 'Error temporal cargando el Bankroll público.',
    canonicalUrl: `${ORIGIN}/b/${handle}`,
    robots: 'noindex,nofollow',
    body: `<section class="card" style="text-align:center;padding:32px 20px">
      <h1>No pudimos cargar este Bankroll</h1>
      <p class="note">Hubo una interrupción momentánea. Intenta de nuevo en unos segundos.</p>
      <div style="margin-top:20px"><a class="cta-pill" href="/b/${escapeHtmlAttr(handle)}">Reintentar</a></div>
    </section>`,
  });
}

function formatMetricAmount(
  unitsOnly: boolean,
  units: number,
  money: number | undefined,
  currency: string | undefined,
): string {
  if (unitsOnly || money === undefined) return fmtSigned(units, 'u');
  return fmtSigned(money, '', currencySymbol(currency));
}

function renderCalendarSection(days: PublicCalendarDay[], unitsOnly: boolean, currency?: string): string {
  if (!days.length) return '';
  const latestMonth = days[days.length - 1].date.slice(0, 7);
  const monthDays = days.filter((d) => d.date.slice(0, 7) === latestMonth);
  const cells = monthDays
    .map((d) => {
      const cls = d.value > 0 ? 'cal-cell cal-pos' : d.value < 0 ? 'cal-cell cal-neg' : 'cal-cell';
      const dayNum = Number(d.date.slice(8, 10));
      const label = unitsOnly
        ? `${d.value > 0 ? '+' : ''}${d.value.toFixed(1)}u`
        : `${d.value > 0 ? '+' : ''}${currencySymbol(currency)}${Math.round(d.value)}`;
      return `<div class="${cls}" aria-label="${escapeHtmlAttr(d.date)}: ${escapeHtmlAttr(label)} (${d.count} picks)">
        <div style="opacity:.75">${dayNum}</div>
        <div class="mono" style="font-weight:700">${escapeHtmlAttr(label)}</div>
      </div>`;
    })
    .join('');

  return `<section class="card">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <strong>Calendario de actividad (${escapeHtmlAttr(latestMonth)})</strong>
      <span class="note" style="margin:0">${monthDays.length} días liquidados</span>
    </div>
    <div class="cal-grid">${cells}</div>
  </section>`;
}

function renderPickCard(pick: PublicPick, unitsOnly: boolean, currency?: string): string {
  const stakeLabel =
    unitsOnly || pick.betAmount === undefined
      ? `${pick.stakeUnits.toFixed(2)}u`
      : `${currencySymbol(currency)}${pick.betAmount.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  let profitLabel = 'Pending';
  let profitClass = 'neu';
  if (pick.result !== 'Pending') {
    const val = unitsOnly || pick.profit == null ? (pick.profitUnits ?? 0) : pick.profit;
    profitLabel = formatMetricAmount(unitsOnly, pick.profitUnits ?? 0, pick.profit ?? undefined, currency);
    profitClass = val > 0 ? 'pos' : val < 0 ? 'neg' : 'neu';
  }

  const aiBadge = pick.aiVerified
    ? '<span class="badge badge-ai" title="Datos extraídos de una captura al crear el pick; el resultado final es reportado por el autor.">Escaneado con IA</span>'
    : '';

  const legsHtml =
    pick.legs && pick.legs.length >= 2
      ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:12px;color:#cbd5e1">${pick.legs
          .map(
            (l) =>
              `<li>${escapeHtmlAttr(l.selection)}${l.matchup ? ` (${escapeHtmlAttr(l.matchup)})` : ''}</li>`,
          )
          .join('')}</ul>`
      : '';

  return `<article class="pick">
    <div class="pick-top">
      <span>${escapeHtmlAttr(pick.league)} · ${escapeHtmlAttr(pick.sportsbook)} · ${escapeHtmlAttr(pick.betDate)}</span>
      <span class="status st-${escapeHtmlAttr(pick.result)}">${escapeHtmlAttr(pick.result)}</span>
    </div>
    <div class="pick-team">${escapeHtmlAttr(pick.team)}</div>
    <div class="pick-meta">
      <span class="mono">Odds ${escapeHtmlAttr(fmtOdds(pick.odds))} · Stake ${escapeHtmlAttr(stakeLabel)}</span>
      <strong class="mono ${profitClass}">${escapeHtmlAttr(profitLabel)}</strong>
    </div>
    ${aiBadge ? `<div style="margin-top:8px">${aiBadge}</div>` : ''}
    ${legsHtml}
  </article>`;
}

export function renderPublicBankrollPage(snap: PublicBankrollSnapshot): string {
  const all: PublicBucketSummary = snap.summary.allTime;
  const pendingOnly = all.settledBets === 0 && all.pending > 0;
  const emptyBankroll = all.totalBets === 0;

  const primaryNetVal = snap.unitsOnly ? all.netUnits : (all.netProfit ?? all.netUnits);
  const netFormatted = pendingOnly
    ? snap.unitsOnly
      ? '0.00u'
      : `${currencySymbol(snap.currency)}0.00`
    : formatMetricAmount(snap.unitsOnly, all.netUnits, all.netProfit, snap.currency);
  const netTone = primaryNetVal > 0 ? 'pos' : primaryNetVal < 0 ? 'neg' : 'neu';
  const roiTone = (all.roi ?? 0) > 0 ? 'pos' : (all.roi ?? 0) < 0 ? 'neg' : 'neu';
  const recordStr =
    all.pushes > 0
      ? `${all.wins}W - ${all.losses}L - ${all.pushes}P`
      : `${all.wins}W - ${all.losses}L`;

  const ogTitle = emptyBankroll
    ? `@${snap.handle} · ${snap.bankrollName} | VaultKeeper`
    : `@${snap.handle} · ${fmtPct(all.roi, true)} ROI (${netFormatted}) | VaultKeeper`;
  const ogDesc = snap.strictMode
    ? `Bankroll Público en Modo Estricto (sin borrado) · Récord ${recordStr} · ${all.totalBets} picks en VaultKeeper.`
    : `Bankroll Público de @${snap.handle} · Récord ${recordStr} · ${all.totalBets} picks en VaultKeeper.`;

  const badges: string[] = [];
  if (snap.strictMode) {
    badges.push(
      `<span class="badge badge-strict">Modo Estricto · Sin borrado${snap.strictLockedAt ? ` · Desde ${escapeHtmlAttr(fmtShortDate(snap.strictLockedAt))}` : ''}</span>`,
    );
  }
  if (snap.unitsOnly) {
    badges.push('<span class="badge">Solo Unidades y ROI</span>');
  }
  if (all.aiScannedCount > 0) {
    badges.push(`<span class="badge badge-ai">${all.aiScannedCount} escaneados con IA</span>`);
  }

  let picksHtml = '';
  if (emptyBankroll) {
    picksHtml = `<section class="card" style="text-align:center;padding:28px 18px">
      <strong>Aún no hay picks publicados en este Bankroll</strong>
      <p class="note">Cuando @${escapeHtmlAttr(snap.handle)} registre su primera apuesta aparecerá aquí automáticamente.</p>
    </section>`;
  } else {
    const strictPicks = snap.strictMode ? snap.recentPicks.filter((p) => p.postStrict) : snap.recentPicks;
    const preStrictPicks = snap.strictMode ? snap.recentPicks.filter((p) => !p.postStrict) : [];

    const firstFive = strictPicks.slice(0, 5).map((p) => renderPickCard(p, snap.unitsOnly, snap.currency)).join('');
    const restStrict = strictPicks.slice(5).map((p) => renderPickCard(p, snap.unitsOnly, snap.currency)).join('');
    const midCta = `<aside class="card" style="border-color:rgba(59,130,246,.45);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
      <div>
        <strong>¿Todavía capturas tus apuestas a mano en Excel?</strong>
        <p class="note" style="margin:4px 0 0">Escanea tus boletos con IA en 5 segundos y comparte tu propio enlace en VaultKeeper.</p>
      </div>
      <a class="cta-pill" href="/?ref=${encodeURIComponent(snap.handle)}#registro">Crear mi Bankroll gratis →</a>
    </aside>`;

    const preStrictHtml =
      preStrictPicks.length > 0
        ? `<div class="divider">Historial previo al Modo Estricto (${snap.preStrictCount} pick(s))</div>${preStrictPicks
            .map((p) => renderPickCard(p, snap.unitsOnly, snap.currency))
            .join('')}`
        : '';

    picksHtml = `<section style="margin-top:18px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <strong>Últimos picks (${snap.recentPicks.length} mostrados de ${all.totalBets})</strong>
        <span class="note" style="margin:0">Actualizado ${escapeHtmlAttr(fmtShortDate(snap.updatedAt))}</span>
      </div>
      ${firstFive}
      ${midCta}
      ${restStrict}
      ${preStrictHtml}
    </section>`;
  }

  const pendingBanner = pendingOnly
    ? `<div class="card" style="border-color:rgba(250,204,21,.35);color:var(--warn)">
        <strong>${all.pending} pick(s) en juego (Pending)</strong> — El ROI se calculará al liquidarse la primera apuesta.
      </div>`
    : '';

  const strictInfoNote = snap.strictMode
    ? `<p class="note"><strong>¿Qué significa Modo Estricto?</strong> Las apuestas publicadas desde ${escapeHtmlAttr(fmtShortDate(snap.strictLockedAt))} no pueden editarse ni borrarse después de la ventana inicial de 3 minutos; solo se liquida su resultado final (Win/Loss/Push). El sello «Escaneado con IA» indica datos extraídos de una captura sin alterar momios ni monto; el resultado final es reportado por el autor.</p>`
    : '';

  const body = `
    <section class="header">
      <div class="handle mono">@${escapeHtmlAttr(snap.handle)}</div>
      <h1>${escapeHtmlAttr(snap.bankrollName)}</h1>
      <div class="badges">${badges.join('')}</div>
      ${strictInfoNote}
    </section>

    ${pendingBanner}

    <section class="kpis" aria-label="Indicadores principales">
      <div class="kpi">
        <div class="kpi-label">${snap.unitsOnly ? 'Beneficio (U)' : 'Beneficio neto'}</div>
        <div class="kpi-val mono ${pendingOnly ? 'neu' : netTone}">${escapeHtmlAttr(netFormatted)}</div>
        <div class="kpi-sub">${all.settledBets} liquidados · ${all.pending} Pending</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">ROI total</div>
        <div class="kpi-val mono ${pendingOnly ? 'neu' : roiTone}">${escapeHtmlAttr(fmtPct(all.roi, true))}</div>
        <div class="kpi-sub">Últ. 30d: ${escapeHtmlAttr(fmtPct(snap.summary.last30Days.roi, true))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Récord</div>
        <div class="kpi-val mono">${escapeHtmlAttr(recordStr)}</div>
        <div class="kpi-sub">Win Rate ${escapeHtmlAttr(fmtPct(all.winRate))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${snap.winStreak >= 2 ? 'Racha activa' : 'CLV promedio'}</div>
        <div class="kpi-val mono ${snap.winStreak >= 2 ? 'pos' : (all.avgClv ?? 0) > 0 ? 'pos' : 'neu'}">${
          snap.winStreak >= 2 ? `${snap.winStreak}W` : escapeHtmlAttr(fmtPct(all.avgClv, true))
        }</div>
        <div class="kpi-sub">Últ. 7d: ${escapeHtmlAttr(fmtPct(snap.summary.last7Days.roi, true))}</div>
      </div>
    </section>

    ${renderCalendarSection(snap.monthlyCalendar, snap.unitsOnly, snap.currency)}
    ${picksHtml}
  `;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    name: ogTitle,
    url: `${ORIGIN}/b/${snap.handle}`,
    inLanguage: 'es',
    mainEntity: {
      '@type': 'Person',
      name: snap.displayName || snap.handle,
      alternateName: `@${snap.handle}`,
    },
  };

  return renderShell({
    title: ogTitle,
    description: ogDesc,
    canonicalUrl: `${ORIGIN}/b/${snap.handle}`,
    robots: emptyBankroll ? 'noindex,follow' : 'index,follow',
    body,
    jsonLd,
    refHandle: snap.handle,
  });
}

function trackPublicView(
  env: WorkerEnv,
  handle: string,
  userAgent: string | null,
  fetchImpl: typeof fetch,
): Promise<void> {
  const apiKey = (env.POSTHOG_KEY ?? '').trim();
  if (!apiKey || isBotUserAgent(userAgent)) return Promise.resolve();
  const host = (env.POSTHOG_HOST ?? 'https://us.i.posthog.com').trim().replace(/\/$/, '');
  return fetchImpl(`${host}/capture/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      event: 'public_bankroll_viewed',
      distinct_id: `pub-${handle}`,
      properties: { handle, surface: 'worker_ssr' },
      timestamp: new Date().toISOString(),
    }),
  })
    .then(() => undefined)
    .catch(() => undefined);
}

export async function handlePublicBankrollRequest(
  request: Request,
  env: WorkerEnv,
  ctx?: WorkerExecutionContext,
  deps: WorkerDeps = {},
): Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const url = new URL(request.url);
  const pathParts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');

  // Only handle `/b/{handle}`
  if (pathParts[0] !== 'b' || pathParts.length !== 2) {
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return makeHtmlResponse(renderNotFoundPage(''), 404, 'public, max-age=60');
  }

  const rawHandle = decodeURIComponent(pathParts[1] ?? '').trim().toLowerCase();
  if (!PUBLIC_HANDLE_REGEX.test(rawHandle) || rawHandle.includes('--')) {
    return makeHtmlResponse(renderNotFoundPage(rawHandle), 404, 'public, max-age=60');
  }

  // Normalized cache key strips ALL query params (?fbclid, ?utm_*, ?ref) to stop viral cache stampedes
  const normalizedCacheUrl = `${ORIGIN}/b/${rawHandle}`;
  const cacheKey = new Request(normalizedCacheUrl, { method: 'GET' });
  const edgeCache: WorkerCacheLike | null =
    deps.cache !== undefined
      ? deps.cache
      : typeof caches !== 'undefined' && 'default' in caches
        ? ((caches as unknown as { default: WorkerCacheLike }).default ?? null)
        : null;

  if (request.method === 'GET' && edgeCache) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      if (ctx) ctx.waitUntil(trackPublicView(env, rawHandle, request.headers.get('user-agent'), fetchImpl));
      return cached;
    }
  }

  const projectId = (env.FIREBASE_PROJECT_ID ?? DEFAULT_FIREBASE_PROJECT_ID).trim();
  const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/publicBankrolls/${encodeURIComponent(rawHandle)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  let upstreamRes: Response;
  try {
    upstreamRes = await fetchImpl(firestoreUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    return makeHtmlResponse(renderErrorRetryPage(rawHandle), 503, 'no-store');
  }
  clearTimeout(timer);

  if (upstreamRes.status === 404) {
    const res404 = makeHtmlResponse(renderNotFoundPage(rawHandle), 404, 'public, max-age=30, s-maxage=60');
    if (request.method === 'GET' && edgeCache) {
      ctx ? ctx.waitUntil(edgeCache.put(cacheKey, res404.clone())) : await edgeCache.put(cacheKey, res404.clone());
    }
    return res404;
  }

  if (!upstreamRes.ok) {
    // Never cache 5xx errors
    return makeHtmlResponse(renderErrorRetryPage(rawHandle), 503, 'no-store');
  }

  let docJson: { fields?: Record<string, FirestoreRestValue> };
  try {
    docJson = (await upstreamRes.json()) as { fields?: Record<string, FirestoreRestValue> };
  } catch {
    return makeHtmlResponse(renderErrorRetryPage(rawHandle), 503, 'no-store');
  }

  const decoded = decodeFirestoreValue({ mapValue: { fields: docJson.fields ?? {} } }) as Partial<PublicBankrollSnapshot>;
  if (decoded.status === 'private') {
    const privRes = makeHtmlResponse(
      renderPrivatePage(rawHandle),
      200,
      'public, max-age=60, s-maxage=120, stale-while-revalidate=300',
    );
    if (request.method === 'GET' && edgeCache) {
      ctx ? ctx.waitUntil(edgeCache.put(cacheKey, privRes.clone())) : await edgeCache.put(cacheKey, privRes.clone());
    }
    return privRes;
  }

  const snapshot: PublicBankrollSnapshot = {
    status: 'active',
    handle: rawHandle,
    displayName: String(decoded.displayName ?? rawHandle),
    bankrollName: String(decoded.bankrollName ?? 'Principal'),
    strictMode: Boolean(decoded.strictMode),
    strictLockedAt: typeof decoded.strictLockedAt === 'string' ? decoded.strictLockedAt : null,
    unitsOnly: decoded.unitsOnly !== false,
    currency: decoded.unitsOnly === false ? (decoded.currency as PublicBankrollSnapshot['currency']) : undefined,
    updatedAt: String(decoded.updatedAt ?? new Date().toISOString()),
    latestBetDate: typeof decoded.latestBetDate === 'string' ? decoded.latestBetDate : null,
    winStreak: Number(decoded.winStreak ?? 0),
    preStrictCount: Number(decoded.preStrictCount ?? 0),
    strictPicksCount: Number(decoded.strictPicksCount ?? 0),
    summary: decoded.summary as PublicBankrollSnapshot['summary'],
    equityCurve: Array.isArray(decoded.equityCurve) ? (decoded.equityCurve as PublicCurvePoint[]) : [],
    monthlyCalendar: Array.isArray(decoded.monthlyCalendar) ? (decoded.monthlyCalendar as PublicCalendarDay[]) : [],
    recentPicks: Array.isArray(decoded.recentPicks) ? (decoded.recentPicks as PublicPick[]) : [],
  };

  const response = makeHtmlResponse(
    renderPublicBankrollPage(snapshot),
    200,
    'public, max-age=60, s-maxage=120, stale-while-revalidate=600',
  );

  if (request.method === 'GET' && edgeCache) {
    ctx ? ctx.waitUntil(edgeCache.put(cacheKey, response.clone())) : await edgeCache.put(cacheKey, response.clone());
  }
  if (ctx) {
    ctx.waitUntil(trackPublicView(env, rawHandle, request.headers.get('user-agent'), fetchImpl));
  }

  return response;
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: WorkerExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/b/')) {
      return handlePublicBankrollRequest(request, env, ctx);
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return makeHtmlResponse(renderNotFoundPage(''), 404, 'no-store');
  },
};
