import {
  calcCLV,
  calcFlatUnitStake,
  calcKellyStake,
  calcToWin,
  impliedProbability,
} from './betMath';

export type Calculator = 'roi' | 'bankroll' | 'cuotas' | 'clv' | 'parlay' | 'kelly';
export type Result = [string, string][];

const number = (n: number, digits = 2) =>
  n.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  });
const percent = (ratio: number) => number(ratio * 100) + ' %';

function parse(raw: string) {
  const value = raw.trim().replace(',', '.').replace('−', '-');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return NaN;
  const n = Number(value);
  return Math.abs(n) <= 1e12 ? n : NaN;
}

function american(n: number, decimal: boolean) {
  if (decimal) {
    if (n <= 1) throw Error('Las cuotas decimales deben ser mayores que 1.');
    return n >= 2 ? (n - 1) * 100 : -100 / (n - 1);
  }
  if (Math.abs(n) < 100) throw Error('Usa Odds de −100 o menores, o de +100 o mayores.');
  return n;
}

function toDecimalOdds(odds: number): number {
  return 1 + calcToWin(1, odds);
}

export function calculate(kind: Calculator, inputs: string[], decimal = false): Result {
  if (kind === 'parlay') {
    const stake = parse(inputs[0] ?? '');
    if (!Number.isFinite(stake) || stake <= 0) {
      throw Error('Ingresa un monto apostado positivo (sin separadores de miles).');
    }
    const rawLegs = inputs.slice(1).filter((v) => v.trim() !== '');
    if (rawLegs.length < 2 || rawLegs.length > 10) {
      throw Error('Agrega entre 2 y 10 selecciones válidas para calcular tu Parlay.');
    }
    let totalDecimal = 1;
    for (const rawLeg of rawLegs) {
      const parsedLeg = parse(rawLeg);
      if (!Number.isFinite(parsedLeg)) {
        throw Error('Completa cada selección del Parlay con una cuota numérica válida.');
      }
      const legAmerican = american(parsedLeg, decimal);
      totalDecimal *= toDecimalOdds(legAmerican);
    }
    if (!Number.isFinite(totalDecimal) || totalDecimal <= 1 || totalDecimal > 1e9) {
      throw Error('La cuota combinada excede el rango soportado.');
    }
    const combinedAmerican =
      totalDecimal >= 2 ? (totalDecimal - 1) * 100 : -100 / (totalDecimal - 1);
    const payout = stake * totalDecimal;
    const profit = payout - stake;
    const americanLabel = (combinedAmerican > 0 ? '+' : '') + number(combinedAmerican);
    return [
      ['Cuota combinada', `${americanLabel} (${number(totalDecimal)})`],
      ['Ganancia neta potencial', number(profit)],
      ['Cobro total (incluye apuesta)', number(payout)],
      ['Probabilidad implícita', percent(1 / totalDecimal)],
    ];
  }

  if (kind === 'kelly') {
    const [bankroll, rawOdds, winProbPct, fraction] = inputs.map(parse);
    if (
      !Number.isFinite(bankroll) ||
      !Number.isFinite(rawOdds) ||
      !Number.isFinite(winProbPct) ||
      !Number.isFinite(fraction)
    ) {
      throw Error('Completa todos los campos con números válidos (sin separadores de miles).');
    }
    if (bankroll <= 0) {
      throw Error('El Bankroll disponible debe ser positivo.');
    }
    if (winProbPct <= 0 || winProbPct >= 100) {
      throw Error('La probabilidad estimada debe estar entre 0.01 % y 99.99 %.');
    }
    if (fraction <= 0 || fraction > 1) {
      throw Error('Usa una fracción de Kelly entre 0.05 (5 %) y 1 (Kelly completo).');
    }
    const odds = american(rawOdds, decimal);
    const rec = calcKellyStake(bankroll, odds, winProbPct, fraction);
    return [
      ['Apuesta sugerida (Kelly)', number(rec.stake)],
      ['Porcentaje de Bankroll', percent(rec.bankrollPct / 100)],
      ['Ventaja estimada (Edge)', percent(rec.edge ?? 0)],
      ['Probabilidad implícita', percent(rec.impliedProb ?? 0)],
    ];
  }

  const [a, b] = inputs.map(parse);
  if (!Number.isFinite(a) || (kind !== 'cuotas' && !Number.isFinite(b))) {
    throw Error('Completa los campos con números sin separadores de miles (máximo 10¹²).');
  }
  switch (kind) {
    case 'roi': {
      if (a <= 0 || b < 0)
        throw Error('El monto apostado debe ser positivo y el cobro al menos cero.');
      return [
        ['ROI', percent((b - a) / a)],
        ['Resultado neto', number(b - a)],
      ];
    }
    case 'bankroll': {
      if (a <= 0 || b <= 0 || b > 100)
        throw Error('Usa un saldo positivo y un porcentaje mayor que 0 y hasta 100.');
      const unit = calcFlatUnitStake(a, b);
      if (!unit || unit > a)
        throw Error('La unidad redondeada debe ser al menos 0.01 y caber en el saldo.');
      return [
        ['Unidad fija', number(unit)],
        ['Saldo menos una unidad', number(a - unit)],
      ];
    }
    case 'cuotas': {
      const odds = american(a, decimal);
      const converted = decimal
        ? (odds > 0 ? '+' : '') + number(odds)
        : number(toDecimalOdds(odds), 6);
      return [
        [decimal ? 'Odds americanos' : 'Cuota decimal', converted],
        ['Probabilidad implícita', percent(impliedProbability(odds)!)],
      ];
    }
    case 'clv': {
      const taken = american(a, decimal);
      const close = american(b, decimal);
      return [
        ['CLV', percent(calcCLV(taken, close)!)],
        ['Probabilidad inicial', percent(impliedProbability(taken)!)],
        ['Probabilidad al cierre', percent(impliedProbability(close)!)],
      ];
    }
  }
}
