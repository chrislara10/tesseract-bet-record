# SEO Foundations & Indexable Landing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `https://vaultkeeper.bet/` fully indexable by Google and AI answer engines—with zero-JS semantic HTML, rich social previews, verified Schema.org JSON-LD, real HTTP 404s, and a conversion-ready Spanish landing unified with `AuthGate` at `/`.

**Architecture:** Extend `AuthGate.tsx` (backed by `PublicLandingSections.tsx`) into a 2-column Hero + Login above-the-fold view with 650+ words of structured product copy below the fold, mirror its semantic HTML inside `<div id="root">` in `index.html` for non-JS crawlers, and use a `localStorage` session hint (`authSessionHint.ts`) in `App.tsx` so anonymous visitors and bots never lose the landing DOM (`CLS <= 0.05`) while Firebase Auth initializes. Add static discovery/social assets (`robots.txt`, `sitemap.xml`, `llms.txt`, `og-image.png`, `404.html`), switch `wrangler.jsonc` to `"404-page"`, and lock everything behind Vitest regression tests in `src/lib/__tests__/`.

**Tech Stack:** TypeScript 5.8, React 19 (`react-dom/server` in Vitest), Vite 6, Tailwind CSS v4, Vitest 3, Cloudflare Workers Static Assets (`wrangler.jsonc`), Python 3 + Pillow (build-time `og-image.png` asset generation).

**Spec:** `docs/superpowers/specs/2026-12-23-seo-foundations-design.md`

## Global Constraints

- Write UI and SEO copy in Spanish while keeping standard English betting terms (`Bankroll`, `Moneyline`, `Spread`, `Odds`, `CLV`, `ROI`, `Win`, `Loss`, `Push`, `Pending`).
- Zero-cost infrastructure: zero new runtime npm dependencies; static files served from `public/` / `dist/` on Cloudflare Workers.
- Do not modify `src/lib/betMath.ts`, `firestore.rules`, or break offline local dev when `isFirebaseConfigured === false`.
- Strict CSP compliance (`public/_headers` and `firebase.json`): never add inline executable `<script>` tags in `index.html` or `public/404.html`; `<script type="application/ld+json">` is allowed as a non-executable data block.
- Schema & Verified-Facts rules: use only verified prices (`0`, `129`, `999` `MXN`) and quotas (`10` welcome scans, `3`/mo recurring, `2` beta bankrolls `< 2027-01-01` / `1` standard); never include `HowTo`, `FAQPage` JSON-LD, fake `aggregateRating`, or unverified `sameAs` links.
- Quality gates: `<title>` 30–60 chars (`56` target), `<meta name="description">` 120–160 chars (`152` target, must not open by restating title), exactly one `<h1>`, logical `h1 -> h2 -> h3` hierarchy, `>= 650` visible words, and `npm run check` (`vitest run && tsc -b && vite build`) must exit `0`.

## Review Focus

- Blocked `localStorage` in strict privacy browsers or headless crawlers (`SecurityError` on `getItem`/`setItem`): `hasAuthSessionHint` and `setAuthSessionHint` must return `false` / no-op without throwing so `App.tsx` renders normally (tested in Task 2).
- Slow or unreachable Firebase Auth in crawlers (`authInitializing === true`): Google/Email auth submit controls in `AuthGate` must stay disabled until ready, while `"Entrar en modo demo local"` remains immediately clickable (tested in Task 3).
- Pre-hydration `<h1>` or pricing drift between `index.html` and React `AuthGate`: `index.html` pre-rendered `<h1>` and JSON-LD prices must match `PRIMARY_H1_TEXT` and product pricing constants (tested in Task 4).
- Accidental inline executable `<script>` breaking production CSP in `index.html` or `public/404.html`: every `<script>` must either have `type="application/ld+json"` or an external `src` attribute (tested in Tasks 1 and 4).
- RFC 9309 group shadowing in `public/robots.txt` or invalid `public/llms.txt`: every named `User-agent` group in `robots.txt` must carry its own `Allow`/`Disallow` rule, and `llms.txt` must start with `# VaultKeeper` (not HTML) and include valid `https://vaultkeeper.bet/` Markdown links (tested in Task 1).

---

### Task 1: Static Discovery, Edge 404 & Open Graph Image Assets

**Files:**
- Create: `public/robots.txt`
- Create: `public/sitemap.xml`
- Create: `public/llms.txt`
- Create: `public/404.html`
- Create: `public/og-image.png`
- Modify: `public/_headers`
- Modify: `wrangler.jsonc`
- Test: `src/lib/__tests__/seoAssets.test.ts`

**Interfaces:**
- Consumes: `public/icon.svg`, brand tokens (`#0a1628`, `#0066ff`, `#6554c0`, `#36b37e`), support email `soporte@vaultkeeper.bet`.
- Produces: Static files at `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/404.html`, `/og-image.png` (`1200x630` PNG `< 200 KB`), UTF-8 headers in `public/_headers`, and `"not_found_handling": "404-page"` in `wrangler.jsonc`.

- [ ] **Step 1: Write failing static-asset tests in `src/lib/__tests__/seoAssets.test.ts`**

```ts
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');

function readPngDimensions(buf: Buffer): { width: number; height: number } {
  // PNG signature (8 bytes) + IHDR length (4) + 'IHDR' (4) + width (4 BE) + height (4 BE)
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe('static SEO & edge discovery assets', () => {
  it('ships a 1200x630 PNG og-image under 200 KB', () => {
    const pngPath = path.join(ROOT, 'public/og-image.png');
    expect(fs.existsSync(pngPath)).toBe(true);
    const buf = fs.readFileSync(pngPath);
    expect(buf.byteLength).toBeGreaterThan(5_000);
    expect(buf.byteLength).toBeLessThan(200 * 1024);
    expect(readPngDimensions(buf)).toEqual({ width: 1200, height: 630 });
  });

  it('ships RFC 9309 compliant robots.txt with sitemap and non-empty AI groups', () => {
    const txt = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8');
    expect(txt).toContain('User-agent: *');
    expect(txt).toContain('Sitemap: https://vaultkeeper.bet/sitemap.xml');
    for (const bot of ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot']) {
      expect(txt).toContain(`User-agent: ${bot}`);
    }
    const groups = txt.split(/\r?\n\r?\n/).map((g) => g.trim()).filter((g) => /^User-agent:/m.test(g));
    for (const group of groups) {
      expect(group).toMatch(/^(Allow|Disallow):/m);
    }
  });

  it('ships valid XML sitemap for https://vaultkeeper.bet/ without deprecated tags', () => {
    const xml = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<loc>https://vaultkeeper.bet/</loc>');
    expect(xml).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    expect(xml).not.toContain('<changefreq>');
    expect(xml).not.toContain('<priority>');
  });

  it('ships Lighthouse 13.8 compliant llms.txt with verified pricing and links', () => {
    const llms = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
    expect(llms.trimStart().startsWith('# VaultKeeper')).toBe(true);
    expect(llms).not.toMatch(/<!doctype html|<html/i);
    expect(llms.length).toBeGreaterThan(250);
    expect(llms).toMatch(/^>\s+.+/m);
    expect(llms).toMatch(/\[.+\]\(https:\/\/vaultkeeper\.bet\/\)/);
    expect(llms).toContain('$129 MXN');
    expect(llms).toContain('$999 MXN');
  });

  it('configures real HTTP 404 via wrangler.jsonc 404-page and CSP-safe public/404.html', () => {
    const wranglerRaw = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
    const wrangler = JSON.parse(wranglerRaw.replace(/^\s*\/\/.*$/gm, ''));
    expect(wrangler.assets?.not_found_handling).toBe('404-page');

    const html404 = fs.readFileSync(path.join(ROOT, 'public/404.html'), 'utf8');
    expect(html404).toMatch(/<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i);
    expect(html404).toContain('href="/"');
    expect(html404).not.toMatch(/<script\b/i);
  });
});
```

- [ ] **Step 2: Run Vitest to verify Task 1 tests fail**

Run: `npx vitest run src/lib/__tests__/seoAssets.test.ts`
Expected: FAIL (`public/og-image.png` does not exist).

- [ ] **Step 3: Generate `public/og-image.png` and create `robots.txt`, `sitemap.xml`, `llms.txt`, `404.html`, `_headers`, and `wrangler.jsonc` updates**

  - Generate `public/og-image.png` (`1200x630`, `< 200 KB`) using a one-off Python Pillow script stored in the conversation scratch directory (`#0a1628` background, cobalt `#0066ff` & violet `#6554c0` glow accents, `VK` rounded badge, headline `"VaultKeeper"`, subtitle `"Control de Bankroll y Registro de Apuestas con IA Visión"`, pills `"ROI · CLV · Paridad Excel · MXN / USD / EUR"`, and `"vaultkeeper.bet"`).
  - Create `public/robots.txt` with `User-agent: *` (`Content-Signal: search=yes, ai-input=yes, ai-train=no`, `Allow: /`), a named AI search/user group (`OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot`, `Perplexity-User`) with `Content-Signal: search=yes, ai-input=yes, ai-train=no` and `Allow: /`, and `Sitemap: https://vaultkeeper.bet/sitemap.xml`.
  - Create `public/sitemap.xml` with `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`, `<loc>https://vaultkeeper.bet/</loc>`, `<lastmod>2026-12-23</lastmod>`.
  - Create `public/llms.txt` in Spanish (keeping English betting terms) with `# VaultKeeper`, `>` blockquote summary, verified feature summary, verified pricing (`Gratis $0`, `PRO $129 MXN/mes`, `PRO $999 MXN/año`), privacy policy (`store: false`, not a sportsbook), and `## Enlaces principales` linking to `https://vaultkeeper.bet/` and `mailto:soporte@vaultkeeper.bet`.
  - Create `public/404.html` (`lang="es"`, `<meta name="robots" content="noindex, nofollow" />`, inline `<style>` allowed by CSP `style-src 'unsafe-inline'`, zero `<script>` tags, Spanish 404 message and `<a href="/">Volver a VaultKeeper</a>`).
  - Append explicit path rules in `public/_headers` for `/llms.txt` and `/robots.txt` (`Content-Type: text/plain; charset=utf-8`) and `/og-image.png` (`Cache-Control: public, max-age=604800`), keeping `/*` security headers intact.
  - Update `wrangler.jsonc` `assets.not_found_handling` from `"single-page-application"` to `"404-page"`.

- [ ] **Step 4: Run Vitest to verify Task 1 tests pass**

Run: `npx vitest run src/lib/__tests__/seoAssets.test.ts`
Expected: PASS (5 passing tests).

---

### Task 2: CLS-Safe Auth Session Hint Helper & `App.tsx` Boot Integration

**Files:**
- Create: `src/lib/authSessionHint.ts`
- Modify: `src/App.tsx:240-260,890-905`
- Modify: `src/components/AuthGate.tsx:15-18` (add optional `authInitializing?: boolean` prop signature so `App.tsx` compiles)
- Test: `src/lib/__tests__/authSessionHint.test.ts`

**Interfaces:**
- Produces in `src/lib/authSessionHint.ts`:
  - `export const AUTH_SESSION_HINT_KEY = 'vk_auth_hint';`
  - `export function hasAuthSessionHint(storage?: Pick<Storage, 'getItem'> | null): boolean`
  - `export function setAuthSessionHint(active: boolean, storage?: Pick<Storage, 'setItem' | 'removeItem'> | null): void`
- Produces in `src/components/AuthGate.tsx`:
  - `export interface AuthGateProps { onContinueDemo: () => void; authInitializing?: boolean; }`

- [ ] **Step 1: Write failing unit tests in `src/lib/__tests__/authSessionHint.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { AUTH_SESSION_HINT_KEY, hasAuthSessionHint, setAuthSessionHint } from '../authSessionHint';

describe('authSessionHint', () => {
  it('stores and clears the session hint flag cleanly', () => {
    const map = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    };

    expect(hasAuthSessionHint(fakeStorage)).toBe(false);
    setAuthSessionHint(true, fakeStorage);
    expect(map.get(AUTH_SESSION_HINT_KEY)).toBe('1');
    expect(hasAuthSessionHint(fakeStorage)).toBe(true);

    setAuthSessionHint(false, fakeStorage);
    expect(hasAuthSessionHint(fakeStorage)).toBe(false);
  });

  it('never throws and returns false when localStorage throws SecurityError', () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };

    expect(() => setAuthSessionHint(true, throwingStorage)).not.toThrow();
    expect(() => setAuthSessionHint(false, throwingStorage)).not.toThrow();
    expect(hasAuthSessionHint(throwingStorage)).toBe(false);
    expect(hasAuthSessionHint(null)).toBe(false);
  });
});
```

- [ ] **Step 2: Run Vitest to verify Task 2 tests fail**

Run: `npx vitest run src/lib/__tests__/authSessionHint.test.ts`
Expected: FAIL (`Cannot find module '../authSessionHint'`).

- [ ] **Step 3: Implement `src/lib/authSessionHint.ts` and wire `src/App.tsx`**

  - Implement `src/lib/authSessionHint.ts` defaulting `storage` to `typeof window !== 'undefined' ? window.localStorage : null`, wrapped in `try / catch`.
  - Add `authInitializing?: boolean` to `AuthGateProps` in `src/components/AuthGate.tsx`.
  - In `src/App.tsx`:
    - Call `setAuthSessionHint(Boolean(nextUser))` inside the `onAuthStateChanged` callback, and `setAuthSessionHint(false)` when signing out.
    - Replace the `!authReady` block (`lines 893-899`): when `!authReady && !demoMode`, if `hasAuthSessionHint()` is `true`, render the existing `"Cargando tu cuenta privada..."` screen; otherwise render `<AuthGate onContinueDemo={() => setDemoMode(true)} authInitializing />`. Preserve `if (!isFirebaseConfigured)` behavior where `authReady` starts `true`.

- [ ] **Step 4: Run Vitest and typecheck to verify Task 2 passes**

Run: `npx vitest run src/lib/__tests__/authSessionHint.test.ts && npm run typecheck`
Expected: PASS and `tsc -b --noEmit` exits `0`.

---

### Task 3: Public Indexable Landing + Unified `AuthGate`

**Files:**
- Create: `src/components/PublicLandingSections.tsx`
- Modify: `src/components/AuthGate.tsx`
- Test: `src/lib/__tests__/publicLanding.test.tsx`

**Interfaces:**
- Consumes: `FREE_MAX_BANKROLLS_BETA`, `FREE_MAX_BANKROLLS_STANDARD`, `FREE_RECURRING_SCANS_PER_MONTH`, `FREE_WELCOME_SCANS_PER_MONTH`, `isEarlyAdopterTimestamp` from `src/lib/cloudStore.ts`; `InfoModalTab` from `src/components/InfoModal.tsx`.
- Produces in `src/components/PublicLandingSections.tsx`:
  - `export const PRIMARY_H1_TEXT = 'Control de Bankroll y registro de apuestas deportivas con IA Visión';`
  - `export interface PublicLandingSectionsProps { onOpenInfo: (tab: InfoModalTab) => void; onContinueDemo: () => void; onSelectAuthMode: (mode: 'login' | 'register') => void; }`
  - `export function PublicLandingSections(props: PublicLandingSectionsProps): JSX.Element`
- Produces in `src/components/AuthGate.tsx`:
  - `export function AuthGate({ onContinueDemo, authInitializing = false }: AuthGateProps): JSX.Element`

- [ ] **Step 1: Write failing rendering & SEO content tests in `src/lib/__tests__/publicLanding.test.tsx`**

```tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AuthGate } from '../../components/AuthGate';
import { PRIMARY_H1_TEXT } from '../../components/PublicLandingSections';
import {
  FREE_RECURRING_SCANS_PER_MONTH,
  FREE_WELCOME_SCANS_PER_MONTH,
} from '../../lib/cloudStore';

function stripHtmlToWords(html: string): string[] {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

describe('AuthGate unified public landing', () => {
  it('renders a single H1, 650+ Spanish words, comparison table, verified pricing, and 5 FAQs', () => {
    const html = renderToStaticMarkup(<AuthGate onContinueDemo={vi.fn()} />);
    const h1Matches = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
    expect(h1Matches).toHaveLength(1);
    expect(h1Matches[0][1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).toBe(
      PRIMARY_H1_TEXT,
    );

    const words = stripHtmlToWords(html);
    expect(words.length).toBeGreaterThanOrEqual(650);

    for (const term of ['Bankroll', 'ROI', 'CLV', 'Odds', 'Moneyline', 'Spread']) {
      expect(html).toContain(term);
    }
    expect(html).toContain('$129');
    expect(html).toContain('$999');
    expect(html).toContain(String(FREE_WELCOME_SCANS_PER_MONTH));
    expect(html).toContain(String(FREE_RECURRING_SCANS_PER_MONTH));
    expect(html).toContain('<table');
    expect([...html.matchAll(/<details\b/gi)].length).toBeGreaterThanOrEqual(5);
    expect(html).toContain('soporte@vaultkeeper.bet');
  });

  it('disables Firebase auth submit controls during authInitializing while keeping demo active', () => {
    const html = renderToStaticMarkup(<AuthGate onContinueDemo={vi.fn()} authInitializing />);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/i);
    const demoBtn = html.match(/<button[^>]*>[\s\S]*?modo demo local[\s\S]*?<\/button>/i)?.[0] ?? '';
    expect(demoBtn).not.toBe('');
    expect(demoBtn).not.toMatch(/\bdisabled\b/i);
  });
});
```

- [ ] **Step 2: Run Vitest to verify Task 3 tests fail**

Run: `npx vitest run src/lib/__tests__/publicLanding.test.tsx`
Expected: FAIL (`Cannot find module '../../components/PublicLandingSections'`).

- [ ] **Step 3: Implement `src/components/PublicLandingSections.tsx` and upgrade `src/components/AuthGate.tsx`**

  - Create `src/components/PublicLandingSections.tsx` exporting `PRIMARY_H1_TEXT` and `PublicLandingSections`:
    1. `section#funciones`: `<h2>` *"Cómo funciona VaultKeeper"* + 3 `<h3>` cards (IA Visión + OCR local con `store: false` para boletos simples, Parlays, SGP y `Freebet`; Gestión de `Bankroll` y `Flat Unit Stake` por sportsbook en `MXN`, `USD`, `EUR`; Analítica `ROI`, `CLV`, calendario mensual, estados `Win`/`Loss`/`Push`/`Pending` y tarjetas 9:16 y 4:5).
    2. `section#vistas-excel`: `<h2>` *"8 vistas analíticas con paridad total de Excel"* detailing `Summary`, `Bet Log`, `Bankroll`, `League`, `Teams`, `Tags`, `Team Trends`, `Ajustes` + `.xlsx`/`.csv` import/export.
    3. `section#vs-excel`: `<h2>` *"VaultKeeper vs llevar tus apuestas en hojas de Excel"* with a semantic HTML `<table>` (`<thead>`, `<th scope="col">`, `<tbody>`) across 5 dimensions.
    4. `section#planes`: `<h2>` *"Planes claros en MXN, sin letra chica"* comparing Plan Gratis (`$0`, `FREE_WELCOME_SCANS_PER_MONTH` escaneos 1er mes, `FREE_RECURRING_SCANS_PER_MONTH`/mes después, bankroll limit via `isEarlyAdopterTimestamp()`) vs VaultKeeper PRO (`$129 MXN/mes` · `$999 MXN/año`, ahorro 35%, escaneos ilimitados *fair-use* 500/mes, carga en lote de hasta 5 capturas y bankrolls ilimitados) with CTAs calling `onSelectAuthMode('register')` and `onContinueDemo`.
    5. `section#preguntas-frecuentes`: `<h2>` *"Preguntas frecuentes sobre control de Bankroll y VaultKeeper"* with 5 `<details><summary>` blocks (not a sportsbook / no real-money wagering, IA Visión + local OCR privacy, `CLV` formula parity, Excel `.xlsx`/`.csv` migration, and Free vs PRO details).
    6. `<footer>`: trust & responsible-gaming notice (+18, informational tool only), links/buttons for `Privacidad`, `Términos`, `Soporte`, and `mailto:soporte@vaultkeeper.bet`.
  - Upgrade `src/components/AuthGate.tsx`:
    - Top header bar with `VK` mark, `VaultKeeper`, anchor links (`#funciones`, `#vs-excel`, `#planes`, `#preguntas-frecuentes`), and quick `"Probar demo"` button.
    - Above-the-fold responsive 2-column grid (`lg:grid-cols-12`): left Hero column (`lg:col-span-7`) with security badge, `<h1>{PRIMARY_H1_TEXT}</h1>`, concise value proposition, feature pills, and CTAs; right Auth card (`lg:col-span-5`, `id="acceso"`) keeping all existing Google/Email login, register, password-reset, and demo flows intact.
    - When `authInitializing` is `true`, disable Google, password-reset, and form submit buttons (`disabled={loading || authInitializing}`), while keeping `"Entrar en modo demo local (sin nube)"` enabled.
    - Render `<PublicLandingSections ... />` inside `<main>` / `<footer>` with no skipped heading levels (`h1 -> h2 -> h3`).

- [ ] **Step 4: Run Vitest and typecheck to verify Task 3 passes**

Run: `npx vitest run src/lib/__tests__/publicLanding.test.tsx && npm run typecheck`
Expected: PASS and `tsc -b --noEmit` exits `0`.

---

### Task 4: Pre-Hydrated `index.html`, Metadata, JSON-LD `@graph` & Full Verification Gate

**Files:**
- Modify: `index.html`
- Modify: `src/lib/__tests__/seoAssets.test.ts`

**Interfaces:**
- Consumes: `PRIMARY_H1_TEXT` from `src/components/PublicLandingSections.tsx`, `https://vaultkeeper.bet/og-image.png`, verified pricing (`"0"`, `"129"`, `"999"` `MXN`).
- Produces: Complete `<head>` metadata, JSON-LD `@graph` (`Organization`, `WebSite`, `WebApplication`), and 650+ words of pre-hydration semantic HTML inside `<div id="root">` in `index.html`.

- [ ] **Step 1: Add failing `index.html` metadata, JSON-LD, CSP & pre-hydration parity tests to `src/lib/__tests__/seoAssets.test.ts`**

```ts
import { PRIMARY_H1_TEXT } from '../../components/PublicLandingSections';

describe('index.html metadata, JSON-LD, CSP, and pre-hydration HTML', () => {
  it('enforces title (30-60 chars), non-templated description (120-160 chars), OG, and Twitter tags', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '';
    expect(title).toBe('Control de Bankroll y Registro de Apuestas | VaultKeeper');
    expect(title.length).toBeGreaterThanOrEqual(30);
    expect(title.length).toBeLessThanOrEqual(60);

    const desc =
      html.match(/<meta\s+name=["']description["']\s+content=["']([^"']+)["']/i)?.[1]?.trim() ?? '';
    expect(desc.length).toBeGreaterThanOrEqual(120);
    expect(desc.length).toBeLessThanOrEqual(160);
    expect(desc.toLowerCase().startsWith(title.toLowerCase().slice(0, 25))).toBe(false);

    expect(html).toContain('href="https://vaultkeeper.bet/"');
    expect(html).toContain('property="og:image" content="https://vaultkeeper.bet/og-image.png"');
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('name="twitter:image" content="https://vaultkeeper.bet/og-image.png"');
  });

  it('embeds valid JSON-LD @graph with verified MXN offers, no retired types, and CSP-safe scripts', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scripts.length).toBeGreaterThanOrEqual(2);

    let jsonLdRaw = '';
    for (const [, attrs, body] of scripts) {
      if (/type=["']application\/ld\+json["']/i.test(attrs)) {
        jsonLdRaw = body.trim();
      } else {
        // CSP check: executable scripts must be external (`src=...`) with empty body
        expect(attrs).toMatch(/\bsrc=["'][^"']+["']/i);
        expect(body.trim()).toBe('');
      }
    }

    const parsed = JSON.parse(jsonLdRaw);
    expect(parsed['@context']).toBe('https://schema.org');
    const types = parsed['@graph'].map((n: { '@type': string }) => n['@type']);
    expect(types).toEqual(['Organization', 'WebSite', 'WebApplication']);
    expect(jsonLdRaw).not.toMatch(/FAQPage|HowTo|aggregateRating/i);

    const webApp = parsed['@graph'].find((n: { '@type': string }) => n['@type'] === 'WebApplication');
    const prices = webApp.offers.map((o: { price: string; priceCurrency: string }) => `${o.price}:${o.priceCurrency}`);
    expect(prices).toEqual(['0:MXN', '129:MXN', '999:MXN']);
  });

  it('ships 650+ pre-hydrated Spanish words and matching single H1 inside #root for non-JS crawlers', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const bodyHtml = html.match(/<body[\s\S]*?>([\s\S]*?)<\/body>/i)?.[1] ?? '';
    const h1s = [...bodyHtml.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
    expect(h1s).toHaveLength(1);
    expect(h1s[0][1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).toBe(PRIMARY_H1_TEXT);

    const visibleWords = bodyHtml
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean);
    expect(visibleWords.length).toBeGreaterThanOrEqual(650);
  });
});
```

- [ ] **Step 2: Run Vitest to verify the new `index.html` tests fail**

Run: `npx vitest run src/lib/__tests__/seoAssets.test.ts`
Expected: FAIL (`<title>` mismatch, missing `og:image`, missing JSON-LD, 0 words inside `#root`).

- [ ] **Step 3: Update `index.html` with complete `<head>`, JSON-LD `@graph`, and pre-hydrated semantic `#root` markup**

  - Update `<head>` in `index.html` with exact `<title>` (`Control de Bankroll y Registro de Apuestas | VaultKeeper`), `<meta name="description">` (`Escanea tickets con IA Visión u OCR, mide tu ROI y CLV por sportsbook y sincroniza con Excel. Crea tu diario privado gratis o prueba la demo sin cuenta.`), `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />`, canonical `https://vaultkeeper.bet/`, complete `og:*` tags (`es_MX`, `1200x630` `/og-image.png`), `twitter:*` tags, and `<script type="application/ld+json">` `@graph` (`Organization`, `WebSite`, `WebApplication` with `0`, `129`, `999` `MXN` `Offer` entries).
  - Inside `<div id="root">...</div>`, add clean semantic HTML (`<header>`, `<main>`, `<h1>` matching `PRIMARY_H1_TEXT`, summary, `#funciones`, `#vistas-excel`, `#vs-excel` `<table>`, `#planes`, `#preguntas-frecuentes` `<details>`, and `<footer>`) styled with existing dark-theme classes so non-JS crawlers index the full 650+ word Spanish content and human visitors on slow connections see a dark `#0a1628` layout before React mounts.

- [ ] **Step 4: Run full project verification gate (`npm run check`)**

Run: `npm run check`
Expected: All Vitest suites PASS, `tsc -b` exits `0`, and `vite build` succeeds producing `dist/index.html`, `dist/og-image.png`, `dist/robots.txt`, `dist/sitemap.xml`, `dist/llms.txt`, and `dist/404.html`.
