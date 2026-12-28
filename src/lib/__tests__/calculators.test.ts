import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { calculate } from '../calculators';
import { pages, renderPage } from '../../../scripts/publicPages';

describe('Calculadoras gratuitas', () => {
  it('calcula ROI sobre el riesgo total y permite pérdidas completas', () => {
    expect(calculate('roi', ['2000', '2180'])[0][1]).toBe('9.00 %');
    expect(calculate('roi', ['110', '20'])[0][1]).toBe('-81.82 %');
    expect(calculate('roi', ['10', '0'])[0][1]).toBe('-100.00 %');
  });
  it('redondea unidades y acepta coma decimal', () => {
    expect(calculate('bankroll', ['1000.50', '1,5'])[0][1]).toBe('15.01');
  });
  it('convierte Odds y conserva la precisión al calcular CLV', () => {
    expect(calculate('cuotas', ['+150'])[0][1]).toBe('2.50');
    expect(calculate('cuotas', ['−200'])[1][1]).toBe('66.67 %');
    expect(calculate('cuotas', ['1.80'], true)[0][1]).toBe('-125.00');
    expect(calculate('cuotas', ['2'], true)[0][1]).toBe('+100.00');
    expect(calculate('clv', ['+120', '+100'])[0][1]).toBe('10.00 %');
    expect(calculate('clv', ['2.00', '2.20'], true)[0][1]).toBe('-9.09 %');
    expect(calculate('clv', ['1.91', '1.95'], true)[0][1]).toBe('-2.05 %');
  });
  it('rechaza datos inválidos', () => {
    for (const bad of ['', '0', 'NaN', '0x40', '-5', '1,2.3']) {
      expect(() => calculate('roi', [bad, '10'])).toThrow();
    }
    expect(() => calculate('bankroll', ['100', '101'])).toThrow();
    expect(() => calculate('cuotas', ['1'], true)).toThrow();
    expect(() => calculate('clv', ['+150', '-99'])).toThrow();
  });
  it('publica páginas enlazadas con URL canónica y contenido sin JavaScript', () => {
    const sitemap = readFileSync('public/sitemap.xml', 'utf8');
    const home = readFileSync('index.html', 'utf8');
    expect(new Set(pages.map(page => page.title)).size).toBe(5);
    for (const page of pages) {
      const html = renderPage(page, '/test.js');
      const url = 'https://vaultkeeper.bet/' + page.slug + '/';
      expect(sitemap).toContain('<loc>' + url + '</loc>');
      expect(home).toContain('href="/' + page.slug + '/"');
      expect(html).toContain('rel="canonical" href="' + url + '"');
      expect(html).toContain('name="twitter:card" content="summary_large_image"');
      expect(html.match(/<h1>/g)).toHaveLength(1);
      expect(html).toContain(page.sections[0][1]);

      const jsonLdMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
      expect(jsonLdMatch).not.toBeNull();
      const parsed = JSON.parse(jsonLdMatch![1]);
      expect(parsed['@context']).toBe('https://schema.org');
      const types = parsed['@graph'].map((n: { '@type': string }) => n['@type']);
      expect(types).toContain('BreadcrumbList');
      expect(types).toContain(page.tool ? 'WebApplication' : 'WebPage');

      if (page.tool) {
        const defaultRows = calculate(page.tool, page.fields!.map(field => field[1]));
        expect(defaultRows.length).toBeGreaterThan(1);
        expect(html).toContain(defaultRows[0][1]);
      }
    }
  });
});
