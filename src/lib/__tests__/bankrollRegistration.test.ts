import { describe, expect, it } from 'vitest';
import seedData from '../../data/seedData.json';
import type { AppState, Bet, RefData } from '../../types/bet';
import {
  buildBankrollBySportsbook,
  buildBankrollTrend,
  buildSummaryByBetType,
} from '../analytics';
import { calcToWin, computeBets } from '../betMath';
import { parseBetSlipText, type ParsedBetSlip } from '../ocrParser';

const seed = seedData as AppState;

const RAW_15_PLAYDOIT_SLIPS: string[] = [
  // #1: Parlay 2 legs NHL Props, +193, $15.00, Loss
  '1+ -140\nPuntos - Jackson Blake (CAR) (incl.\nprérroga)\n\nCAR Hurricanes @ COL Avalanche 4:3\n18/12 - 20:00\n\n1+ -140\nPuntos - Bo Horvat (NYI) (incl. prérroga)\nNY Islanders @ VGS Golden Knights 3:2\n18/12 - 21:00\n\nMomios +193\nApuesta total $15.00\nGanancia Total\n\n18/12 + 18:18 ID: 5797309042 &\n',
  // #2: Straight Soccer Corners, +105, $25.00, Loss
  'Menos de 4,5 +105\n1* mitad - Total Tiros de Esquina\nVancouver vs. New England 1:0\nWhitecaps Revolution\n\n18/12 + 20:00\n\nMomios +105\nApuesta total $25.00\nGanancia Total\n\n18/12 + 20:11 ID: 5797606997 ©\n',
  // #3: Straight Soccer Corners, +137, $50.00, Loss
  'Menos de 3,5 +137\n1* mitad - Total Tiros de Esquina\n\nJEF United Ichihara vs. Cerezo 1:0\nChiba Osaka\n\n18/12 + 22:00\n\nMomios +137\nApuesta total $50.00\nGanancia Total\n\n18/12 - 22:17 ID: 5797905620 ©\n',
  // #4: Parlay 2 legs Soccer, -101, $15.00, Loss
  'Mas de 15,5 -145\nAS Roma Remates Totales\n\nAS Roma vs. Juventus 0:3\n19/12 » 13:45\n\nMás de2,5 @ -567\nTotal\n\nBarcelona vs. Real Sociedad 3:0\n19/12 - 14:00\n\nMomios -101\nApuesta total $15.00\nGanancia Total\n\n19/12 - 08:44 ID: 5799706826 ©\n',
  // #5: Straight NFL Total, -105, $10.00, WIN ($19.52 return -> +$9.5238 profit)
  'Más de 43,5 Q -105\nTotales (incl. prórroga)\n\nNY Jets @ ARZ Cardinals 35:14\n20/12 - 15:05\n\nMomios -105\nApuesta total $10.00\nGanancia Total $19.52\n20/12 + 13:19 ID: 5806581786 ©\n',
  // #6: Straight NFL Spread, -115, $10.00, Loss
  'DEN Broncos (-6,5) -115\nHándicap (incl. prórroga)\n\nDEN Broncos @ LV Raiders 31:30\n20/12 + 15:25\n\nMomios -115\nApuesta total $10.00\nGanancia Total\n\n20/12 + 13:19 ID: 5806581787 ©\n',
  // #7: Parlay 4 legs NFL, +1230, $10.00, Loss
  'Más de 43.5 @ -105\nTotales (incl. prórroga)\n\nNY Jets @ ARZ Cardinals 35:14\n20/12 + 15:05\n\nDEN Broncos (-6,5) -115\nHándicap (incl. prórroga)\n\nDEN Broncos @ LV Raiders 31:30\n20/12 + 15:25\n\nMenos de 51,5 -110\nTotales (incl. prórroga)\n\nDAL Cowboys € LA Rams 23:30\n20/12 + 15:25\n\nDET Lions (+3.5) @ -110\nHándicap (incl. prórroga)\n\nDET Lions @ MIN Vikings 27:24\n20/12 + 19:20\n\nMomios +1230\nApuesta total $10.00\nGanancia Total\n\n20/12 + 13:19 ID: 5806581790 ©\n',
  // #8: Straight Soccer Corners, -125, $60.00, Loss
  'Menos de 4,5 -125\n1* mitad - Total Tiros de Esquina\nWellington Phoenix vs. Auckland FC 1:3\n18/12 « 22:00\n\nMomios -125\nApuesta total $60.00\nGanancia Total\n\n18/12 - 22:03 ID: 5797876141 &\n',
  // #9: Straight NCAAM Spread, -115, $15.00, PUSH ($15.00 refunded -> $0.00 profit)
  "Depaul Blue Demons @ St. John's\n\nSt. John's Red Storm (-11,0) @ -115\nHándicap (incl. prórroga)\n\nDepaul Blue E St. John's Red 61:72\nDemons Storm\n\n19/12 + 19:30\n\nMomios -115\nApuesta total $15.00\nGanancia Total $15.00\n19/12 + 11:47 ID: 5800898152 &\n",
  // #10: Straight Soccer Moneyline, -120, $15.00, WIN ($27.60 return -> +$12.50 Excel formula parity)
  'Liverpool @ -120\nResultado Final (Tiempo Regular)\nLiverpool vs. Tottenham 2:1\n19/12 - 11:30\n\nMomios -120\nApuesta total $15.00\nGanancia Total $27.60\n19/12 - 11:48 ID: 5800903514 &\n',
  // #11: SGP 4 legs NFL Props, +230, $15.00, Loss
  '3 +230\nCHI Bears @ BUF Bills 28:34\ne Anotador de touchdown en cualquier\n\nmomento (incl. prérroga)\n\nJosh Allen (BUF)\n\nMás De 0,5\n\nYardas por tierra del jugador (incl.\n\nprórroga)\n\nJames Cook (BUF) Más De ©\n\n79,5\n\nYardas de recepción del jugador (incl.\n\nprórroga)\n\nRome Odunze (CHI) Más e\n\nDe 39,5\n\nYardas de recepción del jugador (incl.\n\nprórroga)\n\nLuther Burden (CHI) Más e\n\nDe 29,5\n19/12 + 19:20\nMomios +230\nApuesta total $15.00\nGanancia Total\n19/12 - 17:37 ID: 5802444334 &\n',
  // #12: Parlay 2 legs NFL Moneyline, +173, $50.00, Loss
  'CIN Bengals -176\nGanador (incl. prérroga)\n\nCIN Bengals @ CAR Panthers 20:45\n20/12 + 12:00\n\nHOU Texans -136\nGanador (incl. prórroga)\n\nJAX Jaguars @ HOU Texans 16:10\n20/12 - 12:00\n\nMomios +173\nApuesta total $50.00\nGanancia Total\n\n20/12 + 12:24 ID: 5806285653 ©\n',
  // #13: Straight NHL Moneyline, +105, $12.60, Loss
  'Utah Mammoth +105\nGanador (incl. prórroga y penaltis)\nUtah Mammoth @ EDM Oilers 2:3\n19/12 - 14:30\n\nMomios +105\nApuesta total $12.60\nGanancia Total\n\n19/12 + 14:25 ID: 5801776212 &\n',
  // #14: Parlay 2 legs NFL Moneyline, +208, $43.47, Loss
  'IND Colts +107\nGanador (incl. prórroga)\n\nIND Colts Q TEN Titans 14:20\n20/12 + 12:00\n\nHOU Texans -205\nGanador (incl. prérroga)\n\nJAX Jaguars @ HOU Texans 16:10\n20/12 - 12:00\n\nMomios +208\nApuesta total $43.47\nGanancia Total\n\n20/12 - 10:40 ID: 5805624243 ©\n',
  // #15: Straight NHL Moneyline, +100, $15.00, Loss
  'Utah Mammoth +100\nGanador (incl. prórroga y penaltis)\nUtah Mammoth @ EDM Oilers 2:3\n19/12 - 14:30\n\nMomios +100\nApuesta total $15.00\nGanancia Total\n\n19/12 + 13:41 ID: 5801553667 O\n',
];

function parsedSlipToBet(parsed: ParsedBetSlip, index: number, ref: RefData): Bet {
  return {
    id: `playdoit-${index + 1}`,
    bankrollId: 'default',
    betDate: parsed.betDate ?? '2026-12-20',
    sportsbook: parsed.sportsbook ?? ref.sportsbooks[0].name,
    league: parsed.league ?? ref.leagues[0],
    betType: parsed.betType ?? ref.betTypes[0],
    team: parsed.team ?? '',
    betAmount: parsed.betAmount ?? 0,
    odds: parsed.odds ?? -110,
    result: parsed.result ?? 'Pending',
    gameState: 'Pregame',
    betCategory: parsed.betCategory ?? 'Straight',
    opponentOdds: null,
    spread: parsed.spread ?? null,
    total: parsed.total ?? null,
    overUnder: parsed.overUnder ?? null,
    closingLine: null,
    closingTotal: null,
    closingSpread: null,
    opponent: '',
    gameDate: '',
    player: parsed.player ?? '',
    propTarget: parsed.propTarget ?? '',
    tag: '',
    description: parsed.description ?? '',
    legs: parsed.legs.length >= 2 ? parsed.legs : undefined,
  };
}

describe('End-to-End 15-Ticket Scan -> Bet Log -> Client Bankroll Registration', () => {
  const clientRef: RefData = {
    ...seed.ref,
    sportsbooks: [{ name: 'Playdoit', startingBalance: 1000 }],
  };

  it('registers all 15 scanned PlayDoIt tickets into the client Bankroll with exact cent-level math and Firestore schema compliance', () => {
    const bets: Bet[] = RAW_15_PLAYDOIT_SLIPS.map((raw, idx) =>
      parsedSlipToBet(parseBetSlipText(raw, clientRef), idx, clientRef),
    );

    // 1. Firestore rules schema compliance on every single bet
    for (const bet of bets) {
      expect(bet.betDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(bet.sportsbook).toBe('Playdoit'); // Matches user's configured book casing!
      expect(clientRef.leagues).toContain(bet.league);
      expect(clientRef.betTypes).toContain(bet.betType);
      expect(bet.betAmount).toBeGreaterThan(0);
      expect(bet.odds).not.toBe(0);
      expect(['Win', 'Loss', 'Push', 'Pending']).toContain(bet.result);
      expect(bet.team.length).toBeLessThanOrEqual(100);
      expect((bet.description ?? '').length).toBeLessThanOrEqual(2000);
      expect((bet.legs ?? []).length).toBeLessThanOrEqual(25);
    }

    // 2. Category split: 9 Straights, 6 Parlays (including 1 SGP)
    const straights = bets.filter((b) => b.betCategory === 'Straight');
    const parlays = bets.filter((b) => b.betCategory === 'Parlay');
    expect(straights).toHaveLength(9);
    expect(parlays).toHaveLength(6);

    // 3. Compute ledger & summary totals
    const computed = computeBets(bets, clientRef);
    const summary = buildSummaryByBetType(computed, clientRef, '*', 'All_Time');
    expect(summary.total.totalBets).toBe(15);
    expect(summary.total.wins).toBe(2);
    expect(summary.total.losses).toBe(12);
    expect(summary.total.pushes).toBe(1);
    expect(summary.total.pending).toBe(0);
    expect(summary.total.risk).toBeCloseTo(361.07, 2);

    // Expected Excel formula net profit:
    // Win #5 ($10 @ -105) = +9.52380952
    // Win #10 ($15 @ -120) = +12.50
    // Push #9 ($15 @ -115) = 0
    // 12 Losses = -(15 + 25 + 50 + 15 + 10 + 10 + 60 + 15 + 50 + 12.60 + 43.47 + 15) = -321.07
    const expectedProfit = calcToWin(10, -105) + calcToWin(15, -120) - 321.07;
    expect(summary.total.profit).toBeCloseTo(expectedProfit, 6);
    expect(Number(summary.total.profit.toFixed(2))).toBe(-299.05);

    // 4. Client Bankroll balance consolidation (never splits into duplicate PlayDoIt/PLAYDOIT rows)
    const bankroll = buildBankrollBySportsbook(computed, clientRef);
    expect(bankroll.rows).toHaveLength(1);
    expect(bankroll.rows[0].sportsbook).toBe('Playdoit');
    expect(bankroll.rows[0].startingBalance).toBe(1000);
    expect(bankroll.rows[0].pendingRisk).toBe(0);
    expect(bankroll.rows[0].settledProfit).toBeCloseTo(-299.04619, 4);
    expect(Number(bankroll.currentTotal.toFixed(2))).toBe(700.95);

    // 5. Trended bankroll series ends at exact $700.95
    const trend = buildBankrollTrend(computed, clientRef, 'Days', 7, ['Playdoit']);
    expect(trend[trend.length - 1].bankroll).toBe(700.95);
  });

  it('consolidates mixed-case sportsbook names (PLAYDOIT / playdoit / PlayDoIt) in buildBankrollBySportsbook and buildBankrollTrend', () => {
    const ref: RefData = {
      ...seed.ref,
      sportsbooks: [{ name: 'PlayDoIt', startingBalance: 500 }],
    };
    const mixedBets: Bet[] = [
      {
        ...parsedSlipToBet(parseBetSlipText(RAW_15_PLAYDOIT_SLIPS[4], ref), 0, ref),
        sportsbook: 'PLAYDOIT', // Win +$9.5238
      },
      {
        ...parsedSlipToBet(parseBetSlipText(RAW_15_PLAYDOIT_SLIPS[5], ref), 1, ref),
        sportsbook: 'playdoit', // Loss -$10.00
      },
    ];
    const computed = computeBets(mixedBets, ref);
    const bankroll = buildBankrollBySportsbook(computed, ref);
    expect(bankroll.rows).toHaveLength(1);
    expect(bankroll.rows[0].sportsbook).toBe('PlayDoIt');
    expect(Number(bankroll.currentTotal.toFixed(2))).toBe(499.52);

    const trend = buildBankrollTrend(computed, ref, 'Days', 3, ['PlayDoIt']);
    expect(trend[trend.length - 1].bankroll).toBe(499.52);
  });
});
