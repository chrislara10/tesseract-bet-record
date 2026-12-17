import type { ComputedBet } from '../types/bet';
import { formatCurrency, formatOdds, formatPct } from './betMath';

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
}

export interface BetShareInput {
  kind: 'bet';
  bet: ComputedBet;
  bankrollName: string;
  unitValue: number;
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
}

export type ShareCardInput = CalendarShareInput | BetShareInput | StreakShareInput;
export type ShareCardAspect = 'story' | 'post';

export interface ShareCardMetric {
  label: string;
  value: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface ShareCardModel {
  kind: 'calendar' | 'bet' | 'streak';
  badge: string;
  headline: string;
  subline: string;
  heroLabel: string;
  heroValue: string;
  heroTone: 'positive' | 'negative' | 'neutral';
  metrics: ShareCardMetric[];
  details: string[];
  footerRight: string;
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
    heroLabel: hideMoney ? 'RENDIMIENTO EN UNIDADES' : 'BENEFICIO NETO DEL MES',
    heroValue,
    heroTone: tone,
    metrics: [
      {
        label: 'ROI DEL MES',
        value: formatPct(input.roi, 1, true),
        tone: (input.roi ?? 0) > 0 ? 'positive' : (input.roi ?? 0) < 0 ? 'negative' : 'neutral',
      },
      {
        label: 'MEJOR DÍA',
        value: hideMoney
          ? formatUnitsSigned(input.bestDay, input.unitValue, null)
          : formatCurrency(input.bestDay, true),
        tone: input.bestDay > 0 ? 'positive' : 'neutral',
      },
      {
        label: 'PEOR DÍA',
        value: hideMoney
          ? formatUnitsSigned(input.worstDay, input.unitValue, null)
          : formatCurrency(input.worstDay, true),
        tone: input.worstDay < 0 ? 'negative' : 'neutral',
      },
    ],
    details: [
      hideMoney
        ? 'Modo privacidad activo · montos convertidos a unidades'
        : 'Seguimiento verificado en VaultKeeper',
    ],
    footerRight: hideMoney ? 'Unidades reales' : 'Control de Bankroll',
  };
}

export function buildBetShareModel(
  input: BetShareInput,
  hideMoney: boolean,
): ShareCardModel {
  const { bet } = input;
  const profit = bet.profit ?? 0;
  const tone: 'positive' | 'negative' | 'neutral' =
    bet.result === 'Win' ? 'positive' : bet.result === 'Loss' ? 'negative' : 'neutral';

  const title = truncateText(
    bet.team || `${bet.league} ${bet.betType}`,
    46,
  );
  const heroValue =
    bet.result === 'Push'
      ? 'NULA (PUSH)'
      : hideMoney
        ? formatUnitsSigned(profit, input.unitValue, bet.roi)
        : formatCurrency(profit, true);

  const legLines = (bet.legs ?? [])
    .slice(0, 4)
    .map((leg) =>
      truncateText(
        `${leg.selection || leg.matchup}${leg.odds != null ? ` (${formatOdds(leg.odds)})` : ''}`,
        52,
      ),
    );
  if ((bet.legs?.length ?? 0) > 4) {
    legLines.push(`+${(bet.legs?.length ?? 0) - 4} selección(es) más`);
  }

  return {
    kind: 'bet',
    badge: `${bet.league.toUpperCase()} · ${bet.betCategory.toUpperCase()} · ${bet.result.toUpperCase()}`,
    headline: title,
    subline: `${bet.sportsbook} · ${bet.betDate} · ${bet.betType}`,
    heroLabel:
      bet.result === 'Win'
        ? hideMoney
          ? 'GANANCIA EN UNIDADES'
          : 'GANANCIA NETA'
        : bet.result === 'Loss'
          ? hideMoney
            ? 'RESULTADO EN UNIDADES'
            : 'RESULTADO'
          : 'ESTADO',
    heroValue,
    heroTone: tone,
    metrics: [
      {
        label: 'CUOTA (ODDS)',
        value: formatOdds(bet.odds),
        tone: 'neutral',
      },
      {
        label: hideMoney ? 'STAKE (U)' : 'IMPORTE',
        value: hideMoney
          ? formatUnitsUnsigned(bet.betAmount, input.unitValue)
          : formatCurrency(bet.betAmount),
        tone: 'neutral',
      },
      {
        label: bet.clv != null ? 'CLV' : 'ROI',
        value: bet.clv != null ? formatPct(bet.clv, 2, true) : formatPct(bet.roi, 1, true),
        tone:
          (bet.clv ?? bet.roi ?? 0) > 0
            ? 'positive'
            : (bet.clv ?? bet.roi ?? 0) < 0
              ? 'negative'
              : 'neutral',
      },
    ],
    details:
      legLines.length > 0
        ? legLines
        : [
            bet.player
              ? truncateText(`${bet.player}${bet.propTarget ? ` — ${bet.propTarget}` : ''}`, 52)
              : `Ticket registrado en ${bet.sportsbook}`,
          ],
    footerRight: hideMoney ? 'Modo privacidad' : 'Control de Bankroll',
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
            ? 'Seguimiento verificado en unidades · vaultkeeper.bet'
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
  };
}

export function buildShareCardModel(input: ShareCardInput, hideMoney: boolean): ShareCardModel {
  if (input.kind === 'calendar') return buildCalendarShareModel(input, hideMoney);
  if (input.kind === 'streak') return buildStreakShareModel(input, hideMoney);
  return buildBetShareModel(input, hideMoney);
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

  const cardH = 1222;
  const cardTop = aspect === 'story' ? Math.round((H - cardH) / 2) - 40 : 64;
  const offset = cardTop - 64;

  // Outer Glass Card
  drawRoundedRect(ctx, 64, cardTop, W - 128, cardH, 44);
  ctx.fillStyle = 'rgba(14, 27, 49, 0.90)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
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

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 34px "Space Grotesk", Inter, system-ui, sans-serif';
  ctx.fillText('VaultKeeper', 204, 144 + offset);
  ctx.fillStyle = '#a3b3c9';
  ctx.font = '500 21px Inter, system-ui, sans-serif';
  ctx.fillText('Diario privado de apuestas y bankroll', 204, 178 + offset);

  // Category pill
  ctx.font = '700 22px "Space Mono", monospace';
  const badgeText = model.badge;
  const badgeWidth = Math.min(W - 232, ctx.measureText(badgeText).width + 44);
  drawRoundedRect(ctx, 116, 224 + offset, badgeWidth, 46, 23);
  ctx.fillStyle = 'rgba(0, 102, 255, 0.22)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(76, 154, 255, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#4c9aff';
  ctx.fillText(badgeText, 138, 248 + offset);

  // Headline & subline
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 54px "Space Grotesk", Inter, system-ui, sans-serif';
  const titleLines = wrapLines(ctx, model.headline, W - 232, 2);
  let yCursor = 328 + offset;
  for (const line of titleLines) {
    ctx.fillText(line, 116, yCursor);
    yCursor += 64;
  }

  ctx.fillStyle = '#a3b3c9';
  ctx.font = '500 26px Inter, system-ui, sans-serif';
  ctx.fillText(truncateText(model.subline, 58), 116, yCursor + 12);

  // Hero Stat Card
  const heroTop = yCursor + 58;
  drawRoundedRect(ctx, 116, heroTop, W - 232, 240, 32);
  const heroGrad = ctx.createLinearGradient(116, heroTop, W - 116, heroTop + 240);
  heroGrad.addColorStop(0, 'rgba(0, 82, 204, 0.36)');
  heroGrad.addColorStop(1, 'rgba(101, 84, 192, 0.36)');
  ctx.fillStyle = heroGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#d6e0f0';
  ctx.font = '600 22px "Space Mono", monospace';
  ctx.fillText(model.heroLabel, 156, heroTop + 62);

  ctx.fillStyle =
    model.heroTone === 'positive'
      ? '#36b37e'
      : model.heroTone === 'negative'
        ? '#ff5630'
        : '#ffffff';
  ctx.font = '700 84px "Space Mono", monospace';
  ctx.fillText(model.heroValue, 156, heroTop + 158);

  // 3 KPI Tiles
  const tilesTop = heroTop + 276;
  const tileGap = 20;
  const tileWidth = (W - 232 - tileGap * 2) / 3;
  model.metrics.slice(0, 3).forEach((m, idx) => {
    const tx = 116 + idx * (tileWidth + tileGap);
    drawRoundedRect(ctx, tx, tilesTop, tileWidth, 168, 24);
    ctx.fillStyle = 'rgba(17, 31, 56, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#8a9bb5';
    ctx.font = '600 20px "Space Mono", monospace';
    ctx.fillText(m.label, tx + 24, tilesTop + 52);

    ctx.fillStyle =
      m.tone === 'positive'
        ? '#36b37e'
        : m.tone === 'negative'
          ? '#ff5630'
          : '#ffffff';
    ctx.font = '700 36px "Space Mono", monospace';
    ctx.fillText(truncateText(m.value, 14), tx + 24, tilesTop + 114);
  });

  // Details Box
  const detailsTop = tilesTop + 204;
  drawRoundedRect(ctx, 116, detailsTop, W - 232, 224, 24);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.stroke();

  ctx.fillStyle = '#d6e0f0';
  ctx.font = '500 25px Inter, system-ui, sans-serif';
  let detailY = detailsTop + 56;
  for (const line of model.details.slice(0, 4)) {
    ctx.fillText(`• ${line}`, 148, detailY);
    detailY += 44;
  }

  // Footer inside Glass Card
  const cardBottom = cardTop + cardH;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.moveTo(116, cardBottom - 94);
  ctx.lineTo(W - 116, cardBottom - 94);
  ctx.stroke();

  ctx.fillStyle = '#4c9aff';
  ctx.font = '700 28px "Space Mono", monospace';
  ctx.fillText('vaultkeeper.bet', 116, cardBottom - 48);

  ctx.fillStyle = '#8a9bb5';
  ctx.font = '500 22px Inter, system-ui, sans-serif';
  const rightW = ctx.measureText(model.footerRight).width;
  ctx.fillText(model.footerRight, W - 116 - rightW, cardBottom - 48);

  // Extra viral CTA banner at the bottom of 9:16 Story format
  if (aspect === 'story') {
    const pillY = cardBottom + 54;
    const ctaText = 'Escanea tus tickets gratis en vaultkeeper.bet';
    ctx.font = '600 24px Inter, system-ui, sans-serif';
    const ctaW = ctx.measureText(ctaText).width + 72;
    const ctaX = Math.round((W - ctaW) / 2);
    drawRoundedRect(ctx, ctaX, pillY, ctaW, 64, 32);
    ctx.fillStyle = 'rgba(0, 82, 204, 0.30)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(76, 154, 255, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(ctaText, ctaX + 36, pillY + 33);
  }
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('No se pudo exportar la imagen PNG.'));
    }, 'image/png');
  });
}
