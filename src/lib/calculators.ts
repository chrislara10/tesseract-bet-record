import { calcCLV, calcFlatUnitStake, calcToWin, impliedProbability } from './betMath';

export type Calculator = 'roi' | 'bankroll' | 'cuotas' | 'clv';
export type Result = [string, string][];
const number = (n: number, digits = 2) => n.toLocaleString('es-MX', {
  minimumFractionDigits: 2, maximumFractionDigits: digits,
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

export function calculate(kind: Calculator, inputs: string[], decimal = false): Result {
  const [a, b] = inputs.map(parse);
  if (!Number.isFinite(a) || (kind !== 'cuotas' && !Number.isFinite(b))) {
    throw Error('Completa los campos con números sin separadores de miles (máximo 10¹²).');
  }
  switch (kind) {
    case 'roi': {
      if (a <= 0 || b < 0) throw Error('El monto apostado debe ser positivo y el cobro al menos cero.');
      return [['ROI', percent((b - a) / a)], ['Resultado neto', number(b - a)]];
    }
    case 'bankroll': {
      if (a <= 0 || b <= 0 || b > 100) throw Error('Usa un saldo positivo y un porcentaje mayor que 0 y hasta 100.');
      const unit = calcFlatUnitStake(a, b);
      if (!unit || unit > a) throw Error('La unidad redondeada debe ser al menos 0.01 y caber en el saldo.');
      return [['Unidad fija', number(unit)], ['Saldo menos una unidad', number(a - unit)]];
    }
    case 'cuotas': {
      const odds = american(a, decimal);
      const converted = decimal ? (odds > 0 ? '+' : '') + number(odds)
        : number(1 + calcToWin(1, odds), 6);
      return [[decimal ? 'Odds americanos' : 'Cuota decimal', converted],
        ['Probabilidad implícita', percent(impliedProbability(odds)!)]];
    }
    case 'clv': {
      const taken = american(a, decimal);
      const close = american(b, decimal);
      return [['CLV', percent(calcCLV(taken, close)!)],
        ['Probabilidad inicial', percent(impliedProbability(taken)!)],
        ['Probabilidad al cierre', percent(impliedProbability(close)!)]];
    }
  }
}
