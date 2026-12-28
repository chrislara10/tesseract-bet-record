import type { FieldValue, Firestore } from 'firebase-admin/firestore';
import type Stripe from 'stripe';

export function billingChange(event: Stripe.Event) {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const s = event.data.object;
      if (s.mode !== 'subscription' || s.payment_status !== 'paid') return;
      const uid = s.client_reference_id || s.metadata?.uid;
      if (!uid || typeof s.customer !== 'string' || typeof s.subscription !== 'string') {
        throw new Error('Incomplete checkout');
      }
      return { uid, customer: s.customer, subscription: s.subscription };
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object;
      return { customer: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
        subscription: sub.id };
    }
    case 'invoice.payment_failed':
    case 'invoice.payment_succeeded': {
      const invoice = event.data.object;
      if (!invoice.customer || !invoice.subscription) return;
      return {
        customer: typeof invoice.customer === 'string' ? invoice.customer : invoice.customer.id,
        subscription: typeof invoice.subscription === 'string' ? invoice.subscription : invoice.subscription.id,
      };
    }
  }
  return undefined;
}

// The marker and entitlement share a single commit. A failed commit leaves both retryable.
export async function applyBillingEvent(db: Firestore, stripe: Stripe, event: Stripe.Event, now: FieldValue) {
  const change = billingChange(event);
  if (!change) return 'ignored';
  const marker = db.doc('stripe_events/' + event.id);
  return db.runTransaction(async tx => {
    if ((await tx.get(marker)).exists) return 'duplicate';
    const profile = change.uid
      ? await tx.get(db.collection('users').doc(change.uid))
      : (await tx.get(db.collection('users').where('stripeCustomerId', '==', change.customer)
          .limit(1))).docs[0];
    // An invoice can arrive before Checkout. Checkout reads the latest subscription too.
    if (!profile?.exists) {
      if (change.uid) throw new Error('Profile unavailable');
      return 'unlinked';
    }
    const link = db.collection('stripe_links').doc(profile.id);
    const previous = (await tx.get(link)).data();
    if (!change.uid && previous?.stripeSubscriptionId &&
        previous.stripeSubscriptionId !== change.subscription) return 'unrelated';

    // Read current state, including for delayed, reversed or retried deliveries.
    const sub = await stripe.subscriptions.retrieve(change.subscription);
    const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
    if (customer !== change.customer) throw new Error('Subscription customer mismatch');
    if (change.uid && previous?.stripeCheckoutCreated > event.created) return 'stale';
    tx.update(profile.ref, {
      plan: sub.status === 'active' || sub.status === 'trialing' ? 'pro' : 'free',
      subscriptionStatus: sub.status,
      stripeCustomerId: customer,
      updatedAt: now,
    });
    tx.set(link, {
      stripeSubscriptionId: sub.id,
      ...(change.uid ? { stripeCheckoutCreated: event.created } : {}),
      updatedAt: now,
    }, { merge: true });
    tx.create(marker, { type: event.type, processedAt: now });
    return 'processed';
  });
}
