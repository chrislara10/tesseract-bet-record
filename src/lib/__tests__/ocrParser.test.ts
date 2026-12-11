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
});
