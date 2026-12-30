import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { calcKellyStake } from '../betMath';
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
  it('calcula Parlays de 2 a 10 selecciones en formato americano y decimal', () => {
    const americanParlay = calculate('parlay', ['500', '-110', '+120']);
    // 1.9090909 * 2.2 = 4.2 -> +320.00 (4.20), payout 2,100.00, profit 1,600.00
    expect(americanParlay[0][1]).toBe('+320.00 (4.20)');
    expect(americanParlay[1][1]).toBe('1,600.00');
    expect(americanParlay[2][1]).toBe('2,100.00');

    const decimalParlay = calculate('parlay', ['100', '2.00', '2.00', '2.00'], true);
    expect(decimalParlay[0][1]).toBe('+700.00 (8.00)');
    expect(decimalParlay[1][1]).toBe('700.00');
    expect(decimalParlay[2][1]).toBe('800.00');
    expect(decimalParlay[3][1]).toBe('12.50 %');
  });
  it('calcula Criterio de Kelly en paridad exacta con betMath.calcKellyStake', () => {
    const expected = calcKellyStake(10000, 110, 55, 0.25);
    const rows = calculate('kelly', ['10000', '+110', '55', '0.25']);
    expect(rows[0][1]).toBe(
      expected.stake.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    );
    expect(rows[0][1]).toBe('352.27');

    // Negative edge -> 0.00 stake
    const noEdge = calculate('kelly', ['10000', '-110', '45', '0.25']);
    expect(noEdge[0][1]).toBe('0.00');
    expect(noEdge[1][1]).toBe('0.00 %');
  });
  it('rechaza datos inválidos', () => {
    for (const bad of ['', '0', 'NaN', '0x40', '-5', '1,2.3']) {
      expect(() => calculate('roi', [bad, '10'])).toThrow();
    }
    expect(() => calculate('bankroll', ['100', '101'])).toThrow();
    expect(() => calculate('cuotas', ['1'], true)).toThrow();
    expect(() => calculate('clv', ['+150', '-99'])).toThrow();
    expect(() => calculate('parlay', ['500', '-110'])).toThrow();
    expect(() => calculate('parlay', ['0', '-110', '+120'])).toThrow();
    expect(() => calculate('kelly', ['10000', '+110', '100', '0.25'])).toThrow();
    expect(() => calculate('kelly', ['10000', '+110', '55', '1.5'])).toThrow();
  });
  it('publica páginas enlazadas con URL canónica y contenido sin JavaScript', () => {
    const sitemap = readFileSync('public/sitemap.xml', 'utf8');
    const home = readFileSync('index.html', 'utf8');
    expect(new Set(pages.map(page => page.title)).size).toBe(7);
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
