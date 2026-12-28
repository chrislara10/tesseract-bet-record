import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore, doc, getDocFromServer, setDoc,
  updateDoc, serverTimestamp, writeBatch, setLogLevel } from 'firebase/firestore';

const apps = [];
function client(uid) {
  const app = initializeApp({projectId:'demo-vaultkeeper'},'client-'+apps.length);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db,'127.0.0.1',8189,{mockUserToken:{sub:uid}});
  return db;
}

setLogLevel('silent');
const alice = client('alice');
const second = client('alice');
const bob = client('bob');
const path = 'users/alice/bets/one';
const original = {betDate:'2026-01-01', sportsbook:'A', league:'NBA', betType:'Moneyline',
  result:'Pending', odds:110, betAmount:10};
const denied = {code:'permission-denied'};
try {
  await setDoc(doc(alice,'users/alice'),{createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  await setDoc(doc(alice,path),original);
  await assert.rejects(getDocFromServer(doc(bob,path)),denied);
  await assert.rejects(setDoc(doc(bob,path),original),denied);
  for (const field of ['plan','stripeCustomerId','subscriptionStatus']) {
    await assert.rejects(updateDoc(doc(alice,'users/alice'),{[field]:'pro',updatedAt:serverTimestamp()}),denied);
  }
  await assert.rejects(setDoc(doc(alice,'users/alice/usage/2026-12'),{scans:0}),denied);
  const ledger = 'users/alice/config/movements';
  const movement = {id:'tx',type:'deposit',amount:10};
  await setDoc(doc(alice,ledger),{transactions:[movement],updatedAt:serverTimestamp()});
  await assert.rejects(getDocFromServer(doc(bob,ledger)),denied);
  await assert.rejects(setDoc(doc(bob,ledger),{transactions:[],updatedAt:serverTimestamp()}),denied);
  await assert.rejects(setDoc(doc(alice,ledger),{transactions:Array(501).fill(movement),updatedAt:serverTimestamp()}),denied);
  const batch = writeBatch(alice);
  batch.delete(doc(alice,path));
  batch.set(doc(alice,'users/alice/bets/two'),{...original,odds:0});
  await assert.rejects(batch.commit(),denied);
  assert.deepEqual((await getDocFromServer(doc(second,path))).data(),original);
  await Promise.all([updateDoc(doc(second,path),{result:'Win'}),updateDoc(doc(alice,path),{team:'Example'})]);
  assert.deepEqual((await getDocFromServer(doc(alice,path))).data(),{...original,result:'Win',team:'Example'});
  console.log('OK: isolation, billing, quotas, atomic replacement and concurrent field updates');
} finally {
  await Promise.all(apps.map(app=>deleteApp(app)));
}
