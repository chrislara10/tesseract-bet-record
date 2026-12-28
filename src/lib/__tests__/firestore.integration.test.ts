import { expect, it, vi } from 'vitest';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getDocFromServer, getFirestore, setDoc } from 'firebase/firestore';
import { changeMovement, replaceUserBets } from '../cloudStore';
import { getSeedState } from '../storage';

const client = vi.hoisted(() => ({ db: null as ReturnType<typeof getFirestore> | null }));
vi.mock('../firebase', () => ({ get db() { return client.db; } }));

it.runIf(process.env.VK_EMULATOR === '1')('migrates legacy movements and rejects interrupted replacements', async () => {
  const app = initializeApp({projectId:'demo-vaultkeeper'},'integration');
  const db = client.db = getFirestore(app);
  const uid = 'migration-' + Date.now();
  connectFirestoreEmulator(db,'127.0.0.1',8189,{mockUserToken:{sub:uid}});
  const config = doc(db,'users',uid,'config','ref');
  const ledger = doc(db,'users',uid,'config','movements');
  const row = { id:'one',type:'deposit' as const,amount:20,date:'2026-12-01',sportsbook:'A' };
  const state = getSeedState();
  try {
    await setDoc(config,{ transactions:[row] });
    await Promise.all(['two','three'].map(id=>changeMovement(uid,{...row,id})));
    expect((await getDocFromServer(config)).data()?.transactions).toBeUndefined();
    const transactions = (await getDocFromServer(ledger)).data()?.transactions;
    expect(transactions).toHaveLength(3);
    const old = state.bets[0];
    const ref = {...state.ref,transactions};
    await replaceUserBets(uid,[],[old],ref,transactions);
    await expect(replaceUserBets(uid,[old],[{...old,id:'invalid',odds:0}],ref,transactions))
      .rejects.toMatchObject({code:'permission-denied'});
    await changeMovement(uid,'two');
    await expect(replaceUserBets(uid,[old],[],ref,transactions)).rejects.toThrow(/otro dispositivo/);
    expect((await getDocFromServer(doc(db,'users',uid,'bets',old.id))).exists()).toBe(true);
  } finally {
    await deleteApp(app);
  }
},20000);
