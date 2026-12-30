import type { ComputedBet } from '../types/bet';
import { formatCurrency, formatOdds, formatPct } from './betMath';
import { generateQrMatrix } from './qrMatrix';

export interface CalendarShareInput {
  kind: 'calendar';
  monthLabel: string;
  year: number;
  bankrollName: string;
  monthNet: number;
  winDays: number;
  lossDays: number;
  bestDay: number;
  worstDay: number;
  roi: number | null;
  unitValue: number;
  settledCount: number;
  publicHandle?: string;
  strictMode?: boolean;
}

export interface BetShareInput {
  kind: 'bet';
  bet: ComputedBet;
  bankrollName: string;
  unitValue: number;
  publicHandle?: string;
  strictMode?: boolean;
}

export interface StreakShareInput {
  kind: 'streak';
  winStreak: number;
  streakProfit: number;
  totalProfit: number;
  wins: number;
  losses: number;
  roi: number | null;
  recentWins: string[];
  bankrollName: string;
  unitValue: number;
  publicHandle?: string;
  strictMode?: boolean;
}

export interface RecapShareInput {
  kind: 'recap';
  period: 'weekly' | 'monthly';
  periodLabel: string;
  bankrollName: string;
  netProfit: number;
  wins: number;
  losses: number;
  pushes?: number;
  roi: number | null;
  unitValue: number;
  settledCount: number;
  highlights?: string[];
  publicHandle?: string;
  strictMode?: boolean;
}

export type ShareCardInput =
  | CalendarShareInput
  | BetShareInput
  | StreakShareInput
  | RecapShareInput;
export type ShareCardAspect = 'story' | 'post';

export interface ShareCardMetric {
  label: string;
  value: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface ShareCardModel {
  kind: 'calendar' | 'bet' | 'streak' | 'recap';
  badge: string;
  headline: string;
  subline: string;
  heroLabel: string;
  heroValue: string;
  heroTone: 'positive' | 'negative' | 'neutral';
  metrics: ShareCardMetric[];
  details: string[];
  footerRight: string;
  publicHandle?: string;
  strictMode?: boolean;
}

export function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function formatUnitsSigned(amount: number, unitValue: number, fallbackRoi: number | null): string {
  if (Number.isFinite(unitValue) && unitValue > 0) {
    const u = amount / unitValue;
    const sign = u > 0 ? '+' : u < 0 ? '-' : '';
    return `${sign}${Math.abs(u).toFixed(2)}u`;
  }
  if (fallbackRoi != null && Number.isFinite(fallbackRoi)) {
    return `${formatPct(fallbackRoi, 1, true)} ROI`;
  }
  return amount > 0 ? '+ROI' : amount < 0 ? '-ROI' : '0.0u';
}

function formatUnitsUnsigned(amount: number, unitValue: number): string {
  if (Number.isFinite(unitValue) && unitValue > 0) {
    return `${(amount / unitValue).toFixed(2)}u`;
  }
  return '1.0u';
}

export function buildCalendarShareModel(
  input: CalendarShareInput,
  hideMoney: boolean,
): ShareCardModel {
  const tone: 'positive' | 'negative' | 'neutral' =
    input.monthNet > 0 ? 'positive' : input.monthNet < 0 ? 'negative' : 'neutral';
  const heroValue = hideMoney
    ? formatUnitsSigned(input.monthNet, input.unitValue, input.roi)
    : formatCurrency(input.monthNet, true);

  return {
    kind: 'calendar',
    badge: `RESUMEN MENSUAL · ${truncateText(input.bankrollName.toUpperCase(), 20)}`,
    headline: `${input.monthLabel.charAt(0).toUpperCase() + input.monthLabel.slice(1)} ${input.year}`,
    subline: `${input.settledCount} apuesta(s) liquidadas · ${input.winDays} días verdes / ${input.lossDays} rojos`,
    heroLabel: hideMoney ? 'RENDIMIENTO DEL MES (U)' : 'BALANCE NETO DEL MES',
    heroValue,
    heroTone: tone,
    metrics: [
      {
        label: 'ROI MES',
        value: formatPct(input.roi, 1, true),
        tone: (input.roi ?? 0) > 0 ? 'positive' : (input.roi ?? 0) < 0 ? 'negative' : 'neutral',
      },
      {
        label: 'DÍAS VERDES',
        value: `${input.winDays}G / ${input.lossDays}P`,
        tone: input.winDays >= input.lossDays ? 'positive' : 'negative',
      },
      {
        label: 'MEJOR DÍA',
        value:
          input.bestDay > 0
            ? hideMoney
              ? formatUnitsSigned(input.bestDay, input.unitValue, null)
              : formatCurrency(input.bestDay, true)
            : '—',
        tone: input.bestDay > 0 ? 'positive' : 'neutral',
      },
    ],
    details: [
      hideMoney
        ? 'Montos privados ocultos · Métricas en Unidades y ROI'
        : `Peor día: ${input.worstDay < 0 ? formatCurrency(input.worstDay, true) : 'Sin días en rojo'}`,
      'Escanea tus boletos con IA en vaultkeeper.bet',
    ],
    footerRight: 'Control de Bankroll gratis',
    publicHandle: input.publicHandle,
    strictMode: input.strictMode,
  };
}

export function buildBetShareModel(input: BetShareInput, hideMoney: boolean): ShareCardModel {
  const { bet } = input;
  const isSettled = bet.result !== 'Pending';
  const profitVal = isSettled ? (bet.profit ?? 0) : bet.toWin;
  const tone: 'positive' | 'negative' | 'neutral' =
    bet.result === 'Win'
      ? 'positive'
      : bet.result === 'Loss'
        ? 'negative'
        : isSettled
          ? 'neutral'
          : 'positive';

  const heroValue = hideMoney
    ? formatUnitsSigned(profitVal, input.unitValue, bet.roi)
    : formatCurrency(profitVal, true);

  const legsDetails =
    bet.legs && bet.legs.length >= 2
      ? bet.legs.slice(0, 3).map((leg) =>
          truncateText(
            `${leg.selection}${leg.matchup ? ` (${leg.matchup})` : ''}`,
            52,
          ),
        )
      : [
          `${bet.league} · ${bet.betType}${bet.isFreebet ? ' · Freebet (SNR)' : ''}`,
          `${bet.sportsbook} · ${bet.betDate}`,
        ];

  const statusTag =
    bet.result === 'Win'
      ? 'GANADA'
      : bet.result === 'Loss'
        ? 'PERDIDA'
        : bet.result === 'Push'
          ? 'PUSH'
          : 'EN JUEGO';

  return {
    kind: 'bet',
    badge: `${statusTag} · ${bet.betCategory.toUpperCase()} · ${truncateText(bet.sportsbook.toUpperCase(), 14)}`,
    headline: truncateText(bet.team || `${bet.league} ${bet.betType}`, 46),
    subline: `${bet.league} · ${bet.betDate} · ${input.bankrollName}`,
    heroLabel: isSettled
      ? hideMoney
        ? 'RESULTADO EN UNIDADES'
        : 'GANANCIA / PÉRDIDA'
      : hideMoney
        ? 'POR GANAR (U)'
        : 'POR GANAR',
    heroValue,
    heroTone: tone,
    metrics: [
      {
        label: 'MOMIO',
        value: formatOdds(bet.odds),
        tone: bet.odds > 0 ? 'positive' : 'neutral',
      },
      {
        label: hideMoney ? 'UNIDADES' : 'APUESTA',
        value: hideMoney
          ? formatUnitsUnsigned(bet.betAmount, input.unitValue)
          : formatCurrency(bet.betAmount),
        tone: 'neutral',
      },
      {
        label: bet.clv != null ? 'CLV' : 'ESTADO',
        value: bet.clv != null ? formatPct(bet.clv, 1, true) : bet.result,
        tone:
          bet.clv != null
            ? bet.clv > 0
              ? 'positive'
              : bet.clv < 0
                ? 'negative'
                : 'neutral'
            : tone,
      },
    ],
    details: legsDetails,
    footerRight: 'Escanea boletos con IA',
    publicHandle: input.publicHandle,
    strictMode: input.strictMode,
  };
}

export function buildStreakShareModel(
  input: StreakShareInput,
  hideMoney: boolean,
): ShareCardModel {
  const hasStreak = input.winStreak >= 1;
  const displayProfit = hasStreak ? input.streakProfit : input.totalProfit;
  const tone: 'positive' | 'negative' | 'neutral' =
    displayProfit > 0 ? 'positive' : displayProfit < 0 ? 'negative' : 'neutral';
  const settled = input.wins + input.losses;
  const winRate = settled > 0 ? input.wins / settled : null;

  const heroValue = hideMoney
    ? formatUnitsSigned(displayProfit, input.unitValue, input.roi)
    : formatCurrency(displayProfit, true);

  const details =
    input.recentWins.length > 0
      ? input.recentWins.slice(0, 3).map((item) => truncateText(item, 52))
      : [
          hideMoney
            ? 'Seguimiento en unidades · vaultkeeper.bet'
            : 'Control real de Bankroll · vaultkeeper.bet',
        ];

  return {
    kind: 'streak',
    badge: hasStreak
      ? `RACHA ACTIVA · ${truncateText(input.bankrollName.toUpperCase(), 18)}`
      : `DESEMPEÑO · ${truncateText(input.bankrollName.toUpperCase(), 20)}`,
    headline: hasStreak
      ? `${input.winStreak} ${input.winStreak === 1 ? 'victoria seguida' : 'victorias seguidas'}`
      : `Récord ${input.wins}G - ${input.losses}P`,
    subline: `${settled} jugada(s) liquidadas · ${input.wins} ganadas / ${input.losses} perdidas`,
    heroLabel: hasStreak
      ? hideMoney
        ? 'GANANCIA EN LA RACHA'
        : 'BENEFICIO EN LA RACHA'
      : hideMoney
        ? 'RENDIMIENTO TOTAL (U)'
        : 'BENEFICIO ACUMULADO',
    heroValue,
    heroTone: tone,
    metrics: [
      {
        label: 'WIN RATE',
        value: formatPct(winRate, 1),
        tone: (winRate ?? 0) >= 0.524 ? 'positive' : 'neutral',
      },
      {
        label: 'ROI TOTAL',
        value: formatPct(input.roi, 1, true),
        tone: (input.roi ?? 0) > 0 ? 'positive' : (input.roi ?? 0) < 0 ? 'negative' : 'neutral',
      },
      {
        label: 'RÉCORD',
        value: `${input.wins}G-${input.losses}P`,
        tone: input.wins > input.losses ? 'positive' : input.wins < input.losses ? 'negative' : 'neutral',
      },
    ],
    details,
    footerRight: 'Lleva tu bankroll gratis',
    publicHandle: input.publicHandle,
    strictMode: input.strictMode,
  };
}

export function buildRecapShareModel(
  input: RecapShareInput,
  hideMoney: boolean,
): ShareCardModel {
  const tone: 'positive' | 'negative' | 'neutral' =
    input.netProfit > 0 ? 'positive' : input.netProfit < 0 ? 'negative' : 'neutral';
  const settled = input.wins + input.losses;
  const winRate = settled > 0 ? input.wins / settled : null;
  const heroValue = hideMoney
    ? formatUnitsSigned(input.netProfit, input.unitValue, input.roi)
    : formatCurrency(input.netProfit, true);

  const periodTitle = input.period === 'weekly' ? 'RECAP SEMANAL' : 'RECAP MENSUAL';
  const recordText =
    input.pushes && input.pushes > 0
      ? `${input.wins}W-${input.losses}L-${input.pushes}P`
      : `${input.wins}W-${input.losses}L`;

  const details =
    input.highlights && input.highlights.length > 0
      ? input.highlights.slice(0, 3).map((h) => truncateText(h, 52))
      : [
          hideMoney
            ? 'Privacidad activa · Solo Unidades y ROI'
            : `Control de Bankroll · ${input.settledCount} picks liquidados`,
          input.strictMode
            ? 'Modo Estricto activo · Historial sin borrado'
            : 'Escanea tus boletos con IA en 5 segundos',
        ];

  return {
    kind: 'recap',
    badge: `${periodTitle} · ${truncateText(input.bankrollName.toUpperCase(), 18)}`,
    headline: truncateText(input.periodLabel, 44),
    subline: `${input.settledCount} pick(s) liquidados · Récord ${recordText}`,
    heroLabel: hideMoney ? 'RENDIMIENTO NETO (U)' : 'BALANCE NETO',
    heroValue,
    heroTone: tone,
    metrics: [
      {
        label: 'ROI',
        value: formatPct(input.roi, 1, true),
        tone: (input.roi ?? 0) > 0 ? 'positive' : (input.roi ?? 0) < 0 ? 'negative' : 'neutral',
      },
      {
        label: 'WIN RATE',
        value: formatPct(winRate, 1),
        tone: (winRate ?? 0) >= 0.524 ? 'positive' : 'neutral',
      },
      {
        label: 'RÉCORD',
        value: recordText,
        tone: input.wins > input.losses ? 'positive' : input.wins < input.losses ? 'negative' : 'neutral',
      },
    ],
    details,
    footerRight: input.publicHandle ? `vaultkeeper.bet/b/${input.publicHandle}` : 'vaultkeeper.bet',
    publicHandle: input.publicHandle,
    strictMode: input.strictMode,
  };
}

export function buildShareCardModel(input: ShareCardInput, hideMoney: boolean): ShareCardModel {
  if (input.kind === 'calendar') return buildCalendarShareModel(input, hideMoney);
  if (input.kind === 'streak') return buildStreakShareModel(input, hideMoney);
  if (input.kind === 'recap') return buildRecapShareModel(input, hideMoney);
  return buildBetShareModel(input, hideMoney);
}

/**
 * Awaits browser font loading so Canvas text uses Space Grotesk / Space Mono on first render.
 */
export async function ensureShareCardFonts(): Promise<void> {
  try {
    if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // ignore font loading errors
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxPx: number,
  minPx: number,
  maxWidth: number,
  fontBuilder: (px: number) => string,
): number {
  for (let px = maxPx; px >= minPx; px -= 2) {
    ctx.font = fontBuilder(px);
    if (ctx.measureText(text).width <= maxWidth) return px;
  }
  ctx.font = fontBuilder(minPx);
  return minPx;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);

  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = truncateText(lines[maxLines - 1], Math.max(8, lines[maxLines - 1].length - 2));
  }
  return lines;
}

function drawQrCodeOnCanvas(
  ctx: CanvasRenderingContext2D,
  url: string,
  boxX: number,
  boxY: number,
  boxSize: number,
  quietZone = 10,
): void {
  const qr = generateQrMatrix(url);
  drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const innerSize = boxSize - quietZone * 2;
  const modulePx = innerSize / qr.size;
  ctx.fillStyle = '#071020';

  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (!qr.modules[r][c]) continue;
      const x = boxX + quietZone + c * modulePx;
      const y = boxY + quietZone + r * modulePx;
      // Overlap by 0.2px to avoid subpixel hairline seams on mobile exports
      ctx.fillRect(x, y, modulePx + 0.2, modulePx + 0.2);
    }
  }
}

export function renderShareCardToCanvas(
  canvas: HTMLCanvasElement,
  model: ShareCardModel,
  aspect: ShareCardAspect = 'story',
): void {
  const W = 1080;
  const H = aspect === 'story' ? 1920 : 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#071020');
  bg.addColorStop(0.55, '#0a1628');
  bg.addColorStop(1, '#111f38');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient glows
  const glow1 = ctx.createRadialGradient(180, 220, 10, 180, 220, 480);
  glow1.addColorStop(0, 'rgba(0, 102, 255, 0.30)');
  glow1.addColorStop(1, 'rgba(0, 102, 255, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(900, H - 220, 10, 900, H - 220, 500);
  glow2.addColorStop(0, 'rgba(101, 84, 192, 0.32)');
  glow2.addColorStop(1, 'rgba(101, 84, 192, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Keep the entire 9:16 card strictly inside the TikTok / IG Stories safe zone (y = 240..1490)
  const cardH = 1222;
  const cardTop = aspect === 'story' ? 248 : 64;
  const offset = cardTop - 64;
  const cardBottom = cardTop + cardH;

  // Outer Glass Card
  drawRoundedRect(ctx, 64, cardTop, W - 128, cardH, 44);
  ctx.fillStyle = 'rgba(14, 27, 49, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.stroke();

  // Brand Header
  drawRoundedRect(ctx, 116, 118 + offset, 68, 68, 18);
  const brandGrad = ctx.createLinearGradient(116, 118 + offset, 184, 186 + offset);
  brandGrad.addColorStop(0, '#0052cc');
  brandGrad.addColorStop(1, '#6554c0');
  ctx.fillStyle = brandGrad;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 28px "Space Grotesk", Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('VK', 130, 153 + offset);

  const headerTagline = model.strictMode
    ? 'Bankroll Público · Modo Estricto'
    : model.publicHandle
      ? 'Bankroll Público · vaultkeeper.bet'
      : 'Control de Bankroll y apuestas';

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 34px "Space Grotesk", Inter, system-ui, sans-serif';
  ctx.fillText('VaultKeeper', 204, 144 + offset);
  ctx.fillStyle = '#b8c7dc';
  ctx.font = '500 21px Inter, system-ui, sans-serif';
  ctx.fillText(headerTagline, 204, 178 + offset);

  // Category pill (clamped + WCAG AA contrast)
  const maxBadgeInnerW = W - 276;
  const badgeText = truncateText(model.badge, 42);
  fitFontSize(ctx, badgeText, 22, 16, maxBadgeInnerW, (px) => `700 ${px}px "Space Mono", monospace`);
  const badgeWidth = Math.min(W - 232, ctx.measureText(badgeText).width + 44);
  drawRoundedRect(ctx, 116, 222 + offset, badgeWidth, 46, 23);
  ctx.fillStyle = 'rgba(0, 102, 255, 0.24)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(147, 197, 253, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#bfdbfe';
  ctx.fillText(badgeText, 138, 246 + offset);

  // Headline & subline
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 52px "Space Grotesk", Inter, system-ui, sans-serif';
  const titleLines = wrapLines(ctx, model.headline, W - 232, 2);
  let yCursor = 324 + offset;
  for (const line of titleLines) {
    ctx.fillText(line, 116, yCursor);
    yCursor += 60;
  }

  ctx.fillStyle = '#b8c7dc';
  ctx.font = '500 25px Inter, system-ui, sans-serif';
  ctx.fillText(truncateText(model.subline, 56), 116, yCursor + 10);

  // Hero Stat Card
  const heroTop = yCursor + 50;
  drawRoundedRect(ctx, 116, heroTop, W - 232, 226, 32);
  const heroGrad = ctx.createLinearGradient(116, heroTop, W - 116, heroTop + 226);
  heroGrad.addColorStop(0, 'rgba(0, 82, 204, 0.36)');
  heroGrad.addColorStop(1, 'rgba(101, 84, 192, 0.36)');
  ctx.fillStyle = heroGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#d6e0f0';
  ctx.font = '600 22px "Space Mono", monospace';
  ctx.fillText(model.heroLabel, 156, heroTop + 56);

  ctx.fillStyle =
    model.heroTone === 'positive'
      ? '#4ade80'
      : model.heroTone === 'negative'
        ? '#ff7452'
        : '#ffffff';
  fitFontSize(
    ctx,
    model.heroValue,
    84,
    46,
    W - 312,
    (px) => `700 ${px}px "Space Mono", monospace`,
  );
  ctx.fillText(model.heroValue, 156, heroTop + 148);

  // 3 KPI Tiles (auto-fitted to prevent horizontal bleed)
  const tilesTop = heroTop + 254;
  const tileGap = 20;
  const tileWidth = (W - 232 - tileGap * 2) / 3;
  const tileInnerMaxW = tileWidth - 44;

  model.metrics.slice(0, 3).forEach((m, idx) => {
    const tx = 116 + idx * (tileWidth + tileGap);
    drawRoundedRect(ctx, tx, tilesTop, tileWidth, 158, 24);
    ctx.fillStyle = 'rgba(17, 31, 56, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#b8c7dc';
    ctx.font = '600 19px "Space Mono", monospace';
    ctx.fillText(truncateText(m.label, 14), tx + 22, tilesTop + 48);

    ctx.fillStyle =
      m.tone === 'positive'
        ? '#4ade80'
        : m.tone === 'negative'
          ? '#ff7452'
          : '#ffffff';
    const tileVal = truncateText(m.value, 14);
    fitFontSize(ctx, tileVal, 34, 22, tileInnerMaxW, (px) => `700 ${px}px "Space Mono", monospace`);
    ctx.fillText(tileVal, tx + 22, tilesTop + 108);
  });

  // Details Box (compact max 3 lines so QR + URL footer fits cleanly inside card safe zone)
  const detailsTop = tilesTop + 184;
  const footerStripH = 136;
  const detailsH = Math.max(128, cardBottom - footerStripH - 20 - detailsTop);
  drawRoundedRect(ctx, 116, detailsTop, W - 232, detailsH, 24);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '500 24px Inter, system-ui, sans-serif';
  let detailY = detailsTop + 42;
  for (const line of model.details.slice(0, 3)) {
    if (detailY > detailsTop + detailsH - 20) break;
    ctx.fillText(`• ${truncateText(line, 52)}`, 144, detailY);
    detailY += 40;
  }

  // Structured Footer Strip INSIDE Glass Card (safe from TikTok / IG Stories bottom overlays)
  const footerTop = cardBottom - footerStripH;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.beginPath();
  ctx.moveTo(116, footerTop);
  ctx.lineTo(W - 116, footerTop);
  ctx.stroke();

  const qrUrl = model.publicHandle
    ? `https://vaultkeeper.bet/b/${model.publicHandle}`
    : 'https://vaultkeeper.bet/';
  const showQr = Boolean(model.publicHandle) || model.kind === 'recap';

  const qrSize = 108;
  const qrX = W - 116 - qrSize;
  const qrY = footerTop + Math.round((footerStripH - qrSize) / 2);

  if (showQr) {
    drawQrCodeOnCanvas(ctx, qrUrl, qrX, qrY, qrSize, 10);
  }

  const textRightBudget = showQr ? qrX - 140 : W - 232;
  const displayUrl = model.publicHandle
    ? `vaultkeeper.bet/b/${model.publicHandle}`
    : 'vaultkeeper.bet';

  ctx.fillStyle = '#b8c7dc';
  ctx.font = '600 18px "Space Mono", monospace';
  ctx.fillText(
    model.publicHandle
      ? model.strictMode
        ? 'HISTORIAL EN VIVO · MODO ESTRICTO'
        : 'HISTORIAL EN VIVO'
      : 'ESCANEA TUS TICKETS GRATIS',
    116,
    footerTop + 44,
  );

  ctx.fillStyle = '#93c5fd';
  fitFontSize(
    ctx,
    displayUrl,
    28,
    20,
    textRightBudget,
    (px) => `700 ${px}px "Space Mono", monospace`,
  );
  ctx.fillText(displayUrl, 116, footerTop + 82);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 20px Inter, system-ui, sans-serif';
  ctx.fillText(truncateText(model.footerRight, 42), 116, footerTop + 114);
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('No se pudo exportar la imagen PNG.'));
    }, 'image/png');
  });
}
