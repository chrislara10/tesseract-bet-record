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

    const closeMainIdx = html.indexOf('</main>');
    const openFooterIdx = html.indexOf('<footer');
    expect(closeMainIdx).toBeGreaterThan(0);
    expect(openFooterIdx).toBeGreaterThan(closeMainIdx);
  });

  it('disables Firebase auth submit controls during authInitializing while keeping demo active', () => {
    const html = renderToStaticMarkup(<AuthGate onContinueDemo={vi.fn()} authInitializing />);
    const buttons = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/gi)].map((m) => m[0]);

    const googleBtn = buttons.find((b) => b.includes('Continuar con Google')) ?? '';
    const submitBtn = buttons.find((b) => b.includes('type="submit"')) ?? '';
    const demoBtn = buttons.find((b) => b.includes('modo demo')) ?? '';

    expect(googleBtn).toMatch(/\bdisabled=/i);
    expect(submitBtn).toMatch(/\bdisabled=/i);
    expect(demoBtn).not.toBe('');
    expect(demoBtn).not.toMatch(/\bdisabled/i);
  });

  it('prevents 390px mobile grid overflow in #planes and enforces WCAG 2.2 AA touch target classes', () => {
    const html = renderToStaticMarkup(<AuthGate onContinueDemo={vi.fn()} />);
    const planesSection =
      html.match(/<section id="planes"[\s\S]*?<\/section>/i)?.[0] ?? '';
    expect(planesSection).not.toBe('');

    const planArticles = [...planesSection.matchAll(/<article\b[^>]*>/gi)].map((m) => m[0]);
    expect(planArticles).toHaveLength(2);
    for (const tag of planArticles) {
      expect(tag).toContain('min-w-0');
    }
    expect(planesSection).toContain('whitespace-normal');

    const buttons = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/gi)].map((m) => m[0]);
    for (const label of [
      '¿Olvidaste tu contraseña?',
      '¿Primera vez aquí?',
      'modo demo',
      '>Privacidad<',
    ]) {
      const matching = buttons.filter((b) => b.includes(label));
      expect(matching.length).toBeGreaterThan(0);
      for (const btn of matching) {
        expect(btn).toMatch(/bj-btn-(primary|secondary)|min-h-\[44px\]/);
      }
    }

    expect(html).toContain('/calculadora-parlay/');
    expect(html).toContain('/calculadora-kelly/');
  });

  it('uses buyer-centric copy ("Escanea tickets con IA") and strips internal technical jargon', () => {
    const html = renderToStaticMarkup(<AuthGate onContinueDemo={vi.fn()} />);
    expect(html).toContain('1. Escanea tickets con IA');
    expect(html).toContain('VaultKeeper es un diario privado de apuestas deportivas');
    for (const jargon of [
      'IA Visión',
      'u OCR',
      'respaldo OCR',
      'Flat Unit Stake',
      'toWin',
      'Web + PWA',
      '(sin nube)',
    ]) {
      expect(html).not.toContain(jargon);
    }
  });
});
