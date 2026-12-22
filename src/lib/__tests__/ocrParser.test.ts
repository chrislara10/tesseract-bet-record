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

describe('ocrParser — REAL Tesseract outputs across all 15 PlayDoIt settled tickets', () => {
  it('#1 parses PlayDoIt 2-leg NHL Props Parlay (1+ Puntos @ +193, $15.00, Loss)', () => {
    const raw =
      '1+ -140\nPuntos - Jackson Blake (CAR) (incl.\nprérroga)\n\nCAR Hurricanes @ COL Avalanche 4:3\n18/12 - 20:00\n\n1+ -140\nPuntos - Bo Horvat (NYI) (incl. prérroga)\nNY Islanders @ VGS Golden Knights 3:2\n18/12 - 21:00\n\nMomios +193\nApuesta total $15.00\nGanancia Total\n\n18/12 + 18:18 ID: 5797309042 &\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(false);
    expect(parsed.betType).toBe('Prop');
    expect(parsed.league).toBe('NHL');
    expect(parsed.odds).toBe(193);
    expect(parsed.betAmount).toBe(15);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-18');
    expect(parsed.legs).toHaveLength(2);
    expect(parsed.legs[0]).toMatchObject({
      matchup: 'CAR Hurricanes @ COL Avalanche',
      odds: -140,
    });
    expect(parsed.legs[0].selection).toContain('Jackson Blake');
    expect(parsed.legs[1]).toMatchObject({
      matchup: 'NY Islanders @ VGS Golden Knights',
      odds: -140,
    });
    expect(parsed.legs[1].selection).toContain('Bo Horvat');
  });

  it('#2 parses PlayDoIt Straight Soccer Corners (Menos de 4,5 @ +105, $25.00, Loss, wrapped matchup)', () => {
    const raw =
      'Menos de 4,5 +105\n1* mitad - Total Tiros de Esquina\nVancouver vs. New England 1:0\nWhitecaps Revolution\n\n18/12 + 20:00\n\nMomios +105\nApuesta total $25.00\nGanancia Total\n\n18/12 + 20:11 ID: 5797606997 ©\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.legs).toHaveLength(0);
    expect(parsed.betType).toBe('Total');
    expect(parsed.overUnder).toBe('Under');
    expect(parsed.total).toBe(4.5);
    expect(parsed.league).toBe('Soccer');
    expect(parsed.team).toBe('Vancouver Whitecaps vs. New England Revolution');
    expect(parsed.odds).toBe(105);
    expect(parsed.betAmount).toBe(25);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-18');
  });

  it('#3 parses PlayDoIt Straight J-League Corners (Menos de 3,5 @ +137, $50.00, Loss, wrapped matchup)', () => {
    const raw =
      'Menos de 3,5 +137\n1* mitad - Total Tiros de Esquina\n\nJEF United Ichihara vs. Cerezo 1:0\nChiba Osaka\n\n18/12 + 22:00\n\nMomios +137\nApuesta total $50.00\nGanancia Total\n\n18/12 - 22:17 ID: 5797905620 ©\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.legs).toHaveLength(0);
    expect(parsed.betType).toBe('Total');
    expect(parsed.overUnder).toBe('Under');
    expect(parsed.total).toBe(3.5);
    expect(parsed.league).toBe('Soccer');
    expect(parsed.team).toBe('JEF United Ichihara Chiba vs. Cerezo Osaka');
    expect(parsed.odds).toBe(137);
    expect(parsed.betAmount).toBe(50);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-18');
  });

  it('#4 parses PlayDoIt 2-leg European Soccer Parlay (AS Roma + Barcelona @ -101, $15.00, Loss)', () => {
    const raw =
      'Mas de 15,5 -145\nAS Roma Remates Totales\n\nAS Roma vs. Juventus 0:3\n19/12 » 13:45\n\nMás de2,5 @ -567\nTotal\n\nBarcelona vs. Real Sociedad 3:0\n19/12 - 14:00\n\nMomios -101\nApuesta total $15.00\nGanancia Total\n\n19/12 - 08:44 ID: 5799706826 ©\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(false);
    expect(parsed.league).toBe('Soccer');
    expect(parsed.odds).toBe(-101);
    expect(parsed.betAmount).toBe(15);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-19');
    expect(parsed.legs).toHaveLength(2);
    expect(parsed.legs[0]).toMatchObject({ matchup: 'AS Roma vs. Juventus', odds: -145 });
    expect(parsed.legs[1]).toMatchObject({ matchup: 'Barcelona vs. Real Sociedad', odds: -567 });
    expect(parsed.team).toBe('AS Roma · Barcelona');
  });

  it('#5 parses PlayDoIt Straight NFL Total WIN (Más de 43,5 @ -105, $10.00, Ganancia Total $19.52)', () => {
    const raw =
      'Más de 43,5 Q -105\nTotales (incl. prórroga)\n\nNY Jets @ ARZ Cardinals 35:14\n20/12 - 15:05\n\nMomios -105\nApuesta total $10.00\nGanancia Total $19.52\n20/12 + 13:19 ID: 5806581786 ©\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.legs).toHaveLength(0);
    expect(parsed.betType).toBe('Total');
    expect(parsed.overUnder).toBe('Over');
    expect(parsed.total).toBe(43.5);
    expect(parsed.league).toBe('NFL');
    expect(parsed.odds).toBe(-105);
    expect(parsed.betAmount).toBe(10);
    expect(parsed.result).toBe('Win');
    expect(parsed.betDate).toBe('2026-12-20');
  });

  it('#6 parses PlayDoIt Straight NFL Spread (DEN Broncos (-6,5) @ -115, $10.00, Loss)', () => {
    const raw =
      'DEN Broncos (-6,5) -115\nHándicap (incl. prórroga)\n\nDEN Broncos @ LV Raiders 31:30\n20/12 + 15:25\n\nMomios -115\nApuesta total $10.00\nGanancia Total\n\n20/12 + 13:19 ID: 5806581787 ©\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.legs).toHaveLength(0);
    expect(parsed.betType).toBe('Spread');
    expect(parsed.spread).toBe(-6.5);
    expect(parsed.league).toBe('NFL');
    expect(parsed.team).toBe('Denver Broncos');
    expect(parsed.odds).toBe(-115);
    expect(parsed.betAmount).toBe(10);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-20');
  });

  it('#7 parses PlayDoIt 4-leg NFL Parlay (with € misread for @, Momios +1230, $10.00, Loss)', () => {
    const raw =
      'Más de 43.5 @ -105\nTotales (incl. prórroga)\n\nNY Jets @ ARZ Cardinals 35:14\n20/12 + 15:05\n\nDEN Broncos (-6,5) -115\nHándicap (incl. prórroga)\n\nDEN Broncos @ LV Raiders 31:30\n20/12 + 15:25\n\nMenos de 51,5 -110\nTotales (incl. prórroga)\n\nDAL Cowboys € LA Rams 23:30\n20/12 + 15:25\n\nDET Lions (+3.5) @ -110\nHándicap (incl. prórroga)\n\nDET Lions @ MIN Vikings 27:24\n20/12 + 19:20\n\nMomios +1230\nApuesta total $10.00\nGanancia Total\n\n20/12 + 13:19 ID: 5806581790 ©\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(false);
    expect(parsed.league).toBe('NFL');
    expect(parsed.odds).toBe(1230);
    expect(parsed.betAmount).toBe(10);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-20');
    expect(parsed.legs).toHaveLength(4);
    expect(parsed.legs[0]).toMatchObject({ matchup: 'NY Jets @ ARZ Cardinals', odds: -105 });
    expect(parsed.legs[1]).toMatchObject({ matchup: 'DEN Broncos @ LV Raiders', odds: -115 });
    expect(parsed.legs[2]).toMatchObject({ matchup: 'DAL Cowboys @ LA Rams', odds: -110 });
    expect(parsed.legs[3]).toMatchObject({ matchup: 'DET Lions @ MIN Vikings', odds: -110 });
    expect(parsed.team).toBe('NY Jets · DEN Broncos · DAL Cowboys +1');
  });

  it('#8 parses PlayDoIt Straight A-League Corners (Menos de 4,5 @ -125, $60.00, Loss)', () => {
    const raw =
      'Menos de 4,5 -125\n1* mitad - Total Tiros de Esquina\nWellington Phoenix vs. Auckland FC 1:3\n18/12 « 22:00\n\nMomios -125\nApuesta total $60.00\nGanancia Total\n\n18/12 - 22:03 ID: 5797876141 &\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.legs).toHaveLength(0);
    expect(parsed.betType).toBe('Total');
    expect(parsed.overUnder).toBe('Under');
    expect(parsed.total).toBe(4.5);
    expect(parsed.league).toBe('Soccer');
    expect(parsed.team).toBe('Wellington Phoenix vs. Auckland FC');
    expect(parsed.odds).toBe(-125);
    expect(parsed.betAmount).toBe(60);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-18');
  });

  it('#9 parses PlayDoIt Straight NCAAM Spread PUSH / ANULADO (St. Johns (-11,0) @ -115, $15.00 refunded)', () => {
    const raw =
      "Depaul Blue Demons @ St. John's\n\nSt. John's Red Storm (-11,0) @ -115\nHándicap (incl. prórroga)\n\nDepaul Blue E St. John's Red 61:72\nDemons Storm\n\n19/12 + 19:30\n\nMomios -115\nApuesta total $15.00\nGanancia Total $15.00\n19/12 + 11:47 ID: 5800898152 &\n";
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.legs).toHaveLength(0);
    expect(parsed.betType).toBe('Spread');
    expect(parsed.spread).toBe(-11);
    expect(parsed.league).toBe('NCAAM');
    expect(parsed.team).toBe('St. Johns Red Storm Mens Basketball');
    expect(parsed.odds).toBe(-115);
    expect(parsed.betAmount).toBe(15);
    expect(parsed.result).toBe('Push');
    expect(parsed.betDate).toBe('2026-12-19');
  });

  it('#10 parses PlayDoIt Straight EPL Moneyline WIN (Liverpool @ -120, $15.00, Ganancia Total $27.60)', () => {
    const raw =
      'Liverpool @ -120\nResultado Final (Tiempo Regular)\nLiverpool vs. Tottenham 2:1\n19/12 - 11:30\n\nMomios -120\nApuesta total $15.00\nGanancia Total $27.60\n19/12 - 11:48 ID: 5800903514 &\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.legs).toHaveLength(0);
    expect(parsed.betType).toBe('Moneyline');
    expect(parsed.league).toBe('Soccer');
    expect(parsed.team).toBe('Liverpool');
    expect(parsed.odds).toBe(-120);
    expect(parsed.betAmount).toBe(15);
    expect(parsed.result).toBe('Win');
    expect(parsed.betDate).toBe('2026-12-19');
  });

  it('#11 parses PlayDoIt 4-leg NFL SGP (CHI Bears @ BUF Bills, Momios +230, $15.00, Loss)', () => {
    const raw =
      '3 +230\nCHI Bears @ BUF Bills 28:34\ne Anotador de touchdown en cualquier\n\nmomento (incl. prérroga)\n\nJosh Allen (BUF)\n\nMás De 0,5\n\nYardas por tierra del jugador (incl.\n\nprórroga)\n\nJames Cook (BUF) Más De ©\n\n79,5\n\nYardas de recepción del jugador (incl.\n\nprórroga)\n\nRome Odunze (CHI) Más e\n\nDe 39,5\n\nYardas de recepción del jugador (incl.\n\nprórroga)\n\nLuther Burden (CHI) Más e\n\nDe 29,5\n19/12 + 19:20\nMomios +230\nApuesta total $15.00\nGanancia Total\n19/12 - 17:37 ID: 5802444334 &\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(true);
    expect(parsed.betType).toBe('Prop');
    expect(parsed.league).toBe('NFL');
    expect(parsed.odds).toBe(230);
    expect(parsed.betAmount).toBe(15);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-19');
    expect(parsed.legs).toHaveLength(4);
    expect(parsed.legs.every((l) => l.matchup === 'CHI Bears @ BUF Bills')).toBe(true);
    expect(parsed.legs[0].selection).toContain('Josh Allen');
    expect(parsed.legs[1].selection).toContain('James Cook');
    expect(parsed.legs[2].selection).toContain('Rome Odunze');
    expect(parsed.legs[3].selection).toContain('Luther Burden');
    expect(parsed.team).toBe('CHI Bears @ BUF Bills (SGP · 4 sel.)');
  });

  it('#12 parses PlayDoIt 2-leg NFL Moneyline Parlay (CIN Bengals + HOU Texans @ +173, $50.00, Loss)', () => {
    const raw =
      'CIN Bengals -176\nGanador (incl. prérroga)\n\nCIN Bengals @ CAR Panthers 20:45\n20/12 + 12:00\n\nHOU Texans -136\nGanador (incl. prórroga)\n\nJAX Jaguars @ HOU Texans 16:10\n20/12 - 12:00\n\nMomios +173\nApuesta total $50.00\nGanancia Total\n\n20/12 + 12:24 ID: 5806285653 ©\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(false);
    expect(parsed.betType).toBe('Moneyline');
    expect(parsed.league).toBe('NFL');
    expect(parsed.odds).toBe(173);
    expect(parsed.betAmount).toBe(50);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-20');
    expect(parsed.legs).toHaveLength(2);
    expect(parsed.legs[0]).toMatchObject({ matchup: 'CIN Bengals @ CAR Panthers', odds: -176 });
    expect(parsed.legs[1]).toMatchObject({ matchup: 'JAX Jaguars @ HOU Texans', odds: -136 });
  });

  it('#13 parses PlayDoIt Straight NHL Moneyline (Utah Mammoth @ +105, $12.60, Loss, not opponent Oilers)', () => {
    const raw =
      'Utah Mammoth +105\nGanador (incl. prórroga y penaltis)\nUtah Mammoth @ EDM Oilers 2:3\n19/12 - 14:30\n\nMomios +105\nApuesta total $12.60\nGanancia Total\n\n19/12 + 14:25 ID: 5801776212 &\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.legs).toHaveLength(0);
    expect(parsed.betType).toBe('Moneyline');
    expect(parsed.league).toBe('NHL');
    expect(parsed.team).toBe('Utah Mammoth');
    expect(parsed.odds).toBe(105);
    expect(parsed.betAmount).toBe(12.6);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-19');
  });

  it('#14 parses PlayDoIt 2-leg NFL Moneyline Parlay (with Q misread for @, Momios +208, $43.47, Loss)', () => {
    const raw =
      'IND Colts +107\nGanador (incl. prórroga)\n\nIND Colts Q TEN Titans 14:20\n20/12 + 12:00\n\nHOU Texans -205\nGanador (incl. prérroga)\n\nJAX Jaguars @ HOU Texans 16:10\n20/12 - 12:00\n\nMomios +208\nApuesta total $43.47\nGanancia Total\n\n20/12 - 10:40 ID: 5805624243 ©\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Parlay');
    expect(parsed.isSgp).toBe(false);
    expect(parsed.betType).toBe('Moneyline');
    expect(parsed.league).toBe('NFL');
    expect(parsed.odds).toBe(208);
    expect(parsed.betAmount).toBe(43.47);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-20');
    expect(parsed.legs).toHaveLength(2);
    expect(parsed.legs[0]).toMatchObject({ matchup: 'IND Colts @ TEN Titans', odds: 107 });
    expect(parsed.legs[1]).toMatchObject({ matchup: 'JAX Jaguars @ HOU Texans', odds: -205 });
  });

  it('#15 parses PlayDoIt Straight NHL Moneyline (Utah Mammoth @ +100, $15.00, Loss)', () => {
    const raw =
      'Utah Mammoth +100\nGanador (incl. prórroga y penaltis)\nUtah Mammoth @ EDM Oilers 2:3\n19/12 - 14:30\n\nMomios +100\nApuesta total $15.00\nGanancia Total\n\n19/12 + 13:41 ID: 5801553667 O\n';
    const parsed = parseBetSlipText(raw, seed.ref);
    expect(parsed.sportsbook).toBe('PlayDoIt');
    expect(parsed.betCategory).toBe('Straight');
    expect(parsed.legs).toHaveLength(0);
    expect(parsed.betType).toBe('Moneyline');
    expect(parsed.league).toBe('NHL');
    expect(parsed.team).toBe('Utah Mammoth');
    expect(parsed.odds).toBe(100);
    expect(parsed.betAmount).toBe(15);
    expect(parsed.result).toBe('Loss');
    expect(parsed.betDate).toBe('2026-12-19');
  });
});
