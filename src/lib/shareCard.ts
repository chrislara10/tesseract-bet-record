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

export type ShareCardInput = CalendarShareInput | BetShareInput;

export interface ShareCardMetric {
  label: string;
  value: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface ShareCardModel {
  kind: 'calendar' | 'bet';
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
    footerRight: hideMoney ? 'Modo privacidad' : 'vaultkeeper.bet',
  };
}

export function buildShareCardModel(input: ShareCardInput, hideMoney: boolean): ShareCardModel {
  return input.kind === 'calendar'
    ? buildCalendarShareModel(input, hideMoney)
    : buildBetShareModel(input, hideMoney);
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

export function renderShareCardToCanvas(canvas: HTMLCanvasElement, model: ShareCardModel): void {
  const W = 1080;
  const H = 1350;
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
  const glow1 = ctx.createRadialGradient(180, 180, 10, 180, 180, 420);
  glow1.addColorStop(0, 'rgba(0, 102, 255, 0.28)');
  glow1.addColorStop(1, 'rgba(0, 102, 255, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(900, 1140, 10, 900, 1140, 440);
  glow2.addColorStop(0, 'rgba(101, 84, 192, 0.3)');
  glow2.addColorStop(1, 'rgba(101, 84, 192, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Outer Glass Card
  drawRoundedRect(ctx, 64, 64, W - 128, H - 128, 44);
  ctx.fillStyle = 'rgba(14, 27, 49, 0.88)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  // Brand Header
  drawRoundedRect(ctx, 116, 118, 68, 68, 18);
  const brandGrad = ctx.createLinearGradient(116, 118, 184, 186);
  brandGrad.addColorStop(0, '#0052cc');
  brandGrad.addColorStop(1, '#6554c0');
  ctx.fillStyle = brandGrad;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 28px "Space Grotesk", Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('VK', 130, 153);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 34px "Space Grotesk", Inter, system-ui, sans-serif';
  ctx.fillText('VaultKeeper', 204, 144);
  ctx.fillStyle = '#a3b3c9';
  ctx.font = '500 21px Inter, system-ui, sans-serif';
  ctx.fillText('Diario privado de apuestas y bankroll', 204, 178);

  // Category pill
  ctx.font = '700 22px "Space Mono", monospace';
  const badgeText = model.badge;
  const badgeWidth = Math.min(W - 232, ctx.measureText(badgeText).width + 44);
  drawRoundedRect(ctx, 116, 224, badgeWidth, 46, 23);
  ctx.fillStyle = 'rgba(0, 102, 255, 0.22)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(76, 154, 255, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#4c9aff';
  ctx.fillText(badgeText, 138, 248);

  // Headline & subline
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 54px "Space Grotesk", Inter, system-ui, sans-serif';
  const titleLines = wrapLines(ctx, model.headline, W - 232, 2);
  let yCursor = 328;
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

  // Footer
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.moveTo(116, H - 158);
  ctx.lineTo(W - 116, H - 158);
  ctx.stroke();

  ctx.fillStyle = '#4c9aff';
  ctx.font = '700 28px "Space Mono", monospace';
  ctx.fillText('vaultkeeper.bet', 116, H - 112);

  ctx.fillStyle = '#8a9bb5';
  ctx.font = '500 22px Inter, system-ui, sans-serif';
  const rightW = ctx.measureText(model.footerRight).width;
  ctx.fillText(model.footerRight, W - 116 - rightW, H - 112);
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('No se pudo exportar la imagen PNG.'));
    }, 'image/png');
  });
}
