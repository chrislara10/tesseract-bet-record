import { describe, expect, it, vi } from 'vitest';
import { computeBets } from '../betMath';
import { parseWorkbookBuffer } from '../excelIO';
import { planImport } from '../importPlan';
import { getSeedState, saveState } from '../storage';

describe('safe replacement', () => {
  const state = getSeedState();
  const profiles = ['default','other'].map(id => ({ id, name:id, createdAt:'2026-01-01' }));
  const tx = { id:'x', bankrollId:'default', date:'2026-01-01', sportsbook:'A', type:'deposit' as const, amount:10 };
  const imported = { bets:[state.bets[0]], ref:{ ...state.ref, transactions:[tx] } };

  it('keeps unrelated bets and movements intact', () => {
    const current = { ...state, ref:{ ...state.ref, transactions:[{...tx,id:'old'}] } };
    const {next,old} = planImport(current,imported,profiles,'other',2);
    expect(old).toHaveLength(0);
    expect(next.bets).toHaveLength(state.bets.length+1);
    expect(next.ref.transactions?.map(t=>t.bankrollId)).toEqual(['default','other']);
    expect(current.ref.transactions).toHaveLength(1);
  });

  it('guards the account-wide limit before writes', () => {
    const current = { ...state, ref:{ ...state.ref, transactions:Array(500).fill(tx) } };
    expect(()=>planImport(current,imported,profiles,'other',2)).toThrow(/500/);
  });

  it('reports browser quota failure', () => {
    vi.stubGlobal('localStorage',{ setItem: () => { throw new Error('QuotaExceededError'); } });
    try { expect(saveState(state)).toBe(false); } finally { vi.unstubAllGlobals(); }
  });

  it('never silently truncates an oversized CSV', () => {
    const csv = 'Date,Sportsbook,Amount,Odds\n' + '2026-01-01,A,100,120\n'.repeat(10001);
    expect(()=>parseWorkbookBuffer(new TextEncoder().encode(csv).buffer,state.ref)).toThrow(/10 000/);
  });

  it.each([10000, 50000])('retains every row and the cumulative balance for %i bets', n => {
    const bets = Array.from({length:n}, (_,i)=>({
      ...state.bets[0], id:String(i), result:'Loss' as const, betAmount:1, isFreebet:false,
    }));
    const result = computeBets(bets,{...state.ref,sportsbooks:[{name:'A',startingBalance:n}]});
    expect(result).toHaveLength(n);
    expect(result[n-1].endingBankroll).toBe(0);
  });
});
