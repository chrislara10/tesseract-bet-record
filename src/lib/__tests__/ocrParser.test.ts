import { describe, expect, it } from 'vitest';
import seedData from '../../data/seedData.json';
import type { AppState } from '../../types/bet';
import { decimalToAmerican, parseBetSlipText } from '../ocrParser';

const seed = seedData as AppState;

describe('ocrParser — sportsbook bet slip extraction', () => {
  it('parses an English DraftKings Moneyline slip', () => {
    const sample = `
      DraftKings Sportsbook
      MLB · Moneyline
      Detroit Tigers +130
      Wager: $25.00
      To Win: $32.50
      WON
    `;
    const parsed = parseBetSlipText(sample, seed.ref);
    expect(parsed.sportsbook).toBe('DraftKings');
    expect(parsed.league).toBe('MLB');
    expect(parsed.team).toBe('Detroit Tigers');
    expect(parsed.betType).toBe('Moneyline');
    expect(parsed.odds).toBe(130);
    expect(parsed.betAmount).toBe(25);
    expect(parsed.result).toBe('Win');
  });

  it('parses a Spanish Bet365 / Caliente slip with decimal odds and Spread', () => {
    const sample = `
      Caliente.mx
      NBA Hándicap
      Los Angeles Lakers -5.5
      Cuota: 1.91
      Apuesta: $200
      Pago potencial: $382
      Pendiente
    `;
    const parsed = parseBetSlipText(sample, seed.ref);
    expect(parsed.sportsbook).toBe('Caliente');
    expect(parsed.league).toBe('NBA');
    expect(parsed.team).toBe('Los Angeles Lakers');
    expect(parsed.betType).toBe('Spread');
    expect(parsed.spread).toBe(-5.5);
    expect(parsed.odds).toBe(decimalToAmerican(1.91));
    expect(parsed.betAmount).toBe(200);
    expect(parsed.result).toBe('Pending');
  });

  it('parses a FanDuel Over/Under Total slip', () => {
    const sample = `
      FanDuel
      Chicago Bulls Over 223.5 -110
      Stake: $15
    `;
    const parsed = parseBetSlipText(sample, seed.ref);
    expect(parsed.sportsbook).toBe('FanDuel');
    expect(parsed.team).toBe('Chicago Bulls');
    expect(parsed.betType).toBe('Total');
    expect(parsed.overUnder).toBe('Over');
    expect(parsed.total).toBe(223.5);
    expect(parsed.odds).toBe(-110);
    expect(parsed.betAmount).toBe(15);
  });

  it('parses all 4 legs of a Spanish Novibet multi-game combinada slip', () => {
    const sample = `
      Novibet
      Apuesta Combinada @ +205
      4 Selecciones
      Importe del retiro de fondo $25.00
      Más de 22.5 @-294
      Franz Wagner - Puntos
      21
      CHI Bulls @ ORL Magic
      Más de 14.5 @-303
      LeBron James - Puntos
      12
      DET Pistons @ PHI 76ers
      Más de 18.5 @-278
      Zion Williamson - Puntos
      31
      NO Pelicans @ BKN Nets
      Más de 20.5 @-385
      Cooper Flagg - Puntos
      25
      DAL Mavericks - POR Trail Blazers
      Perdida
    `;
    const parsed = parseBetSlipText(sample, seed.ref);
    expect(parsed.sportsbook).toBe('Novibet');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.betType).toBe('Prop');
    expect(parsed.odds).toBe(205);
    expect(parsed.betAmount).toBe(25);
    expect(parsed.result).toBe('Loss');
    expect(parsed.league).toBe('NBA');
    expect(parsed.isSgp).toBe(false);
    expect(parsed.legs).toHaveLength(4);
    expect(parsed.legs[0].matchup).toBe('CHI Bulls @ ORL Magic');
    expect(parsed.legs[0].selection).toContain('Franz Wagner');
    expect(parsed.legs[0].odds).toBe(-294);
    expect(parsed.legs[3].matchup).toBe('DAL Mavericks - POR Trail Blazers');
    expect(parsed.legs[3].selection).toContain('Cooper Flagg');
    expect(parsed.legs[3].odds).toBe(-385);
    expect(parsed.team).toBe('CHI Bulls · DET Pistons · NO Pelicans +1');
  });

  it('parses a 3-leg Same Game Parlay (SGP) from a single matchup', () => {
    const sample = `
      DraftKings
      Same Game Parlay +450
      Los Angeles Lakers @ Boston Celtics
      LeBron James Over 24.5 Points -115
      Jayson Tatum Over 7.5 Rebounds -120
      Lakers +4.5 -110
      Stake: $20
    `;
    const parsed = parseBetSlipText(sample, seed.ref);
    expect(parsed.sportsbook).toBe('DraftKings');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(true);
    expect(parsed.odds).toBe(450);
    expect(parsed.betAmount).toBe(20);
    expect(parsed.legs).toHaveLength(3);
    expect(parsed.legs.every((l) => l.matchup === 'Los Angeles Lakers @ Boston Celtics')).toBe(true);
    expect(parsed.legs[0].selection).toContain('LeBron James');
    expect(parsed.legs[1].selection).toContain('Jayson Tatum');
    expect(parsed.legs[2].selection).toContain('Lakers +4.5');
  });

  it('parses REAL Tesseract output from CREADOR DE APUESTAS (SGP) screenshot', () => {
    const rawTesseract = `
      [XX J + CREADOR DE APUESTAS | 0+186
      Importe del retiro de fondo $50.00
      2 Selecciones ~ 2 N
      O O MIN vikings
      1 Ganador del partido (Prórroga Incluida)
      mo
      O © Justin Jefferson
      Más de 0.5 Total de touchdowns
      r
    `;
    const parsed = parseBetSlipText(rawTesseract, seed.ref);
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(true);
    expect(parsed.odds).toBe(186);
    expect(parsed.betAmount).toBe(50);
    expect(parsed.league).toBe('NFL');
    expect(parsed.legs).toHaveLength(2);
    expect(parsed.legs[0].selection).toContain('MIN vikings');
    expect(parsed.legs[0].selection).toContain('Ganador del partido');
    expect(parsed.legs[1].selection).toContain('Justin Jefferson');
    expect(parsed.legs[1].selection).toContain('Más de 0.5');
  });

  it('parses REAL Tesseract output from 4-leg Apuesta Combinada screenshot', () => {
    const rawTesseract = `
      © Apuesta Combinada @+205
      Importe del retiro de fondo $25.00
      ASelecciones ~ P i

      © D más de225 0-294
      Franz Wagner - Puntos

      2

      CHI Bulls © ORL Magic
      © D más de 145 0-303
      LeBron James - Puntos

      12

      DET Pistons @ PHI 76ers
      © B más de 185 0-278
      Zion Williamson - Puntos

      a

      NO Pelicans © BKN Nets
      © Y más de20.5 0-385
      Cooper Flagg - Puntos

      25

      DAL Mavericks - POR Trail Blazers
    `;
    const parsed = parseBetSlipText(rawTesseract, seed.ref);
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(false);
    expect(parsed.odds).toBe(205);
    expect(parsed.betAmount).toBe(25);
    expect(parsed.league).toBe('NBA');
    expect(parsed.legs).toHaveLength(4);
    expect(parsed.legs[0]).toMatchObject({
      matchup: 'CHI Bulls @ ORL Magic',
      odds: -294,
    });
    expect(parsed.legs[0].selection).toContain('Franz Wagner');
    expect(parsed.legs[1]).toMatchObject({
      matchup: 'DET Pistons @ PHI 76ers',
      odds: -303,
    });
    expect(parsed.legs[2]).toMatchObject({
      matchup: 'NO Pelicans @ BKN Nets',
      odds: -278,
    });
    expect(parsed.legs[3]).toMatchObject({
      matchup: 'DAL Mavericks - POR Trail Blazers',
      odds: -385,
    });
    expect(parsed.team).toBe('CHI Bulls · DET Pistons · NO Pelicans +1');
  });

  it('parses REAL Novibet Ticket 1 (GANADORAS Straight — Menos de 4.5 córners @ -111, $32.00)', () => {
    const rawTesseract = `
      [
      novibet GANADORAS
      *, Menos de 4.5 -111
      12 Mitad - Más/Menos de $32.00
      córners Ganadoras $60.83
      0
      Levski Sofia - Ludogorets Razgrad
      15/12/2026 ,09:58:27
    `;
    const parsed = parseBetSlipText(rawTesseract, seed.ref);
    expect(parsed.sportsbook).toBe('Novibet');
    expect(parsed.result).toBe('Win');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.betType).toBe('Total');
    expect(parsed.overUnder).toBe('Under');
    expect(parsed.total).toBe(4.5);
    expect(parsed.odds).toBe(-111);
    expect(parsed.betAmount).toBe(32);
    expect(parsed.betDate).toBe('2026-12-15');
    expect(parsed.team).toBe('Levski Sofia - Ludogorets Razgrad');
    expect(parsed.league).toBe('Soccer');
  });

  it('parses REAL Novibet Ticket 2 (GANADORAS Straight — Empate 1ª Mitad @ -111, $60.00, NOT Push)', () => {
    const rawTesseract = `
      LJ
      novibet GANADORAS.
      *, Empate -111
      12 Mitad Resultado $60.00
      0-0 Ganadoras $114.06
      CE Europa - Malaga
      15/12/2026 12:18:24
    `;
    const parsed = parseBetSlipText(rawTesseract, seed.ref);
    expect(parsed.sportsbook).toBe('Novibet');
    expect(parsed.result).toBe('Win');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.betType).toBe('Moneyline');
    expect(parsed.odds).toBe(-111);
    expect(parsed.betAmount).toBe(60);
    expect(parsed.betDate).toBe('2026-12-15');
    expect(parsed.team).toBe('CE Europa - Malaga');
    expect(parsed.league).toBe('Soccer');
  });

  it('parses REAL Novibet Ticket 3 (PERDEDOR Acumulador 3 opciones @ +159, Apuesta $161.94)', () => {
    const rawTesseract = `
      [J
      novibet PERDEDOR.
      Acumulador +159
      3 opciones Apuesta $161.94
      *> Más de 1.5 -200
      Juventus - Goles Más/Menos de
      1
      Juventus - Monza
      O +; Menos de 3.5 -303
      Goles Más/Menos de
      2
      Hull City - Tottenham
      O +; Menos de 3.5 -333
      Goles Más/Menos de
      2
      Espanyol - Celta Vigo
    `;
    const parsed = parseBetSlipText(rawTesseract, seed.ref);
    expect(parsed.sportsbook).toBe('Novibet');
    expect(parsed.result).toBe('Loss');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.odds).toBe(159);
    expect(parsed.betAmount).toBe(161.94);
    expect(parsed.league).toBe('Soccer');
    expect(parsed.legs).toHaveLength(3);
    expect(parsed.legs[0]).toMatchObject({ matchup: 'Juventus - Monza', odds: -200 });
    expect(parsed.legs[1]).toMatchObject({ matchup: 'Hull City - Tottenham', odds: -303 });
    expect(parsed.legs[2]).toMatchObject({ matchup: 'Espanyol - Celta Vigo', odds: -333 });
    expect(parsed.team).toBe('Juventus · Hull City · Espanyol');
  });

  it('parses REAL Novibet Ticket 4 (PERDEDORA Acumulador 2 Creador SGP blocks @ +165, Apuesta $15.00)', () => {
    const rawTesseract = `
      novibet PERDEDORA
      © Acumulador +165
      A Apuesta $15.00
      2 opciones E
      © *> Creador -120
      O O Manchester City
      Resultado final 2?
      5-0
      () Ganada por Pago Anticipado por 2 Goles
      O O Más de 1.5
      Goles Más/Menos de 27
      5
      o © Más deo5
      Total de Remates a puerta
      6
      Manchester City - Bradford
      © + Creador -225
      O O Barcelona
      Resultado final
      0-3
      O O Más de 2.5
      Goles Más/Menos de
      3
      os
      Barcelona anotará en ambas mitades
      Real Zaragoza - Barcelona
    `;
    const parsed = parseBetSlipText(rawTesseract, seed.ref);
    expect(parsed.sportsbook).toBe('Novibet');
    expect(parsed.result).toBe('Loss');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.odds).toBe(165);
    expect(parsed.betAmount).toBe(15);
    expect(parsed.league).toBe('Soccer');
    expect(parsed.legs).toHaveLength(2);
    expect(parsed.legs[0]).toMatchObject({ matchup: 'Manchester City - Bradford', odds: -120 });
    expect(parsed.legs[0].selection).toContain('Manchester City');
    expect(parsed.legs[1]).toMatchObject({ matchup: 'Real Zaragoza - Barcelona', odds: -225 });
    expect(parsed.legs[1].selection).toContain('Barcelona');
    expect(parsed.team).toBe('Manchester City · Real Zaragoza');
  });
});
