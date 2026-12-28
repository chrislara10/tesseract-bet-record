import { describe, expect, it } from 'vitest';
import { applyBillingEvent } from '../../../functions/src/billing';

describe('Stripe delivery', () => {
  it('retries a failed commit and processes a duplicate only once', async () => {
    const event = { id:'evt1', type:'checkout.session.completed', created:10, data:{object:{
      mode:'subscription', payment_status:'paid', client_reference_id:'alice', customer:'c', subscription:'s',
    }}};
    const docs = new Map<string, unknown>([['users/alice', {}]]);
    let fail = true;
    const db = {
      doc: (path:string) => path,
      collection: (path:string) => ({ doc:(id:string) => path+'/'+id }),
      async runTransaction(run: Function) {
        const writes = new Map<string, unknown>();
        const result = await run({
          get: (ref:string) => ({ref, id:'alice', exists:docs.has(ref), data:()=>docs.get(ref)}),
          set:writes.set.bind(writes), update:writes.set.bind(writes), create:writes.set.bind(writes),
        });
        if (fail) throw new Error('offline');
        writes.forEach((v,k)=>docs.set(k,v));
        return result;
      },
    };
    let status = 'active';
    const stripe = {subscriptions:{retrieve: async () => ({id:'s',customer:'c',status})}};
    const deliver = () => applyBillingEvent(db as never,stripe as never,event as never, new Date() as never);
    await expect(deliver()).rejects.toThrow('offline');
    expect(docs.size).toBe(1);
    fail = false;
    expect(await deliver()).toBe('processed');
    expect(await deliver()).toBe('duplicate');
    expect(docs.get('users/alice')).toMatchObject({plan:'pro'});
    status = 'canceled';
    event.id = 'evt2';
    await deliver();
    expect(docs.get('users/alice')).toMatchObject({plan:'free'});
  });
});
