import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRIMARY_H1_TEXT } from '../../components/PublicLandingSections';
import {
  FREE_RECURRING_SCANS_PER_MONTH,
  FREE_WELCOME_SCANS_PER_MONTH,
  PRO_FAIR_USE_SCANS_PER_MONTH,
} from '../cloudStore';

const ROOT = path.resolve(__dirname, '../../..');

function readPngDimensions(buf: Buffer): { width: number; height: number } {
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
    const groups = txt
      .split(/\r?\n\r?\n/)
      .map((g) => g.trim())
      .filter((g) => /^User-agent:/m.test(g));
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

    const h2Sections = llms.split(/^##\s+/m).slice(1);
    expect(h2Sections.length).toBeGreaterThanOrEqual(1);
    for (const sec of h2Sections) {
      expect(sec).toMatch(/\[[^\]]+\]\((https?:\/\/|mailto:)[^)]+\)/);
    }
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

  it('ships Android PWA/TWA-ready manifest.webmanifest with PNG/maskable icons and buyer copy', () => {
    const raw = fs.readFileSync(path.join(ROOT, 'public/manifest.webmanifest'), 'utf8');
    expect(raw).not.toContain('IA Visión');
    const manifest = JSON.parse(raw) as {
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    const requiredPngs = [
      { file: 'public/icon-192.png', size: 192, src: '/icon-192.png' },
      { file: 'public/icon-512.png', size: 512, src: '/icon-512.png' },
      { file: 'public/icon-maskable-512.png', size: 512, src: '/icon-maskable-512.png' },
    ];
    for (const icon of requiredPngs) {
      expect(manifest.icons.some((item) => item.src === icon.src && item.type === 'image/png')).toBe(
        true,
      );
      const buf = fs.readFileSync(path.join(ROOT, icon.file));
      expect(readPngDimensions(buf)).toEqual({ width: icon.size, height: icon.size });
    }
    expect(
      manifest.icons.some((item) => item.src === '/icon-maskable-512.png' && item.purpose === 'maskable'),
    ).toBe(true);
  });
});

describe('index.html metadata, JSON-LD, CSP, and pre-hydration HTML', () => {
  it('enforces title (30-60 chars), non-templated description (120-160 chars), OG, and Twitter tags', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '';
    expect(title).toBe('Control de Bankroll y Registro de Apuestas | VaultKeeper');
    expect(title.length).toBeGreaterThanOrEqual(30);
    expect(title.length).toBeLessThanOrEqual(60);

    const desc =
      html
        .match(/<meta[\s\S]*?name=["']description["'][\s\S]*?content=["']([^"']+)["']/i)?.[1]
        ?.trim() ?? '';
    expect(desc.length).toBeGreaterThanOrEqual(120);
    expect(desc.length).toBeLessThanOrEqual(160);
    expect(desc.toLowerCase().startsWith(title.toLowerCase().slice(0, 25))).toBe(false);

    expect(html).toContain('rel="canonical" href="https://vaultkeeper.bet/"');
    expect(html).toContain('property="og:type" content="website"');
    expect(html).toContain('property="og:locale" content="es_MX"');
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
        expect(attrs).toMatch(/\bsrc=["'][^"']+["']/i);
        expect(body.trim()).toBe('');
      }
    }

    expect(jsonLdRaw).not.toBe('');
    const parsed = JSON.parse(jsonLdRaw);
    expect(parsed['@context']).toBe('https://schema.org');
    const types = parsed['@graph'].map((n: { '@type': string }) => n['@type']);
    expect(types).toEqual(['Organization', 'WebSite', 'WebApplication']);
    expect(jsonLdRaw).not.toMatch(/FAQPage|HowTo|aggregateRating/i);

    const webApp = parsed['@graph'].find(
      (n: { '@type': string }) => n['@type'] === 'WebApplication',
    );
    const prices = webApp.offers.map(
      (o: { price: string; priceCurrency: string }) => `${o.price}:${o.priceCurrency}`,
    );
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
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean);
    expect(visibleWords.length).toBeGreaterThanOrEqual(650);

    const tbodyRows = [
      ...(bodyHtml.match(/<tbody>([\s\S]*?)<\/tbody>/i)?.[1]?.matchAll(/<tr\b/gi) ?? []),
    ];
    expect(tbodyRows).toHaveLength(5);

    const llms = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
    for (const quota of [
      FREE_WELCOME_SCANS_PER_MONTH,
      FREE_RECURRING_SCANS_PER_MONTH,
      PRO_FAIR_USE_SCANS_PER_MONTH,
    ]) {
      expect(bodyHtml).toContain(String(quota));
      expect(llms).toContain(String(quota));
    }

    expect(bodyHtml).toContain('1. Escanea tickets con IA');
    for (const jargon of ['IA Visión', 'u OCR', 'Flat Unit Stake', 'toWin', 'Web + PWA']) {
      expect(bodyHtml).not.toContain(jargon);
    }
  });
});
