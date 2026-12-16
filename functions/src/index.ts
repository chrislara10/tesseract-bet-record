import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { GoogleGenAI } from '@google/genai';
import Stripe from 'stripe';

initializeApp();
const db = getFirestore();
const authAdmin = getAuth();

const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const STRIPE_SECRET_KEY = defineSecret('STRIPE_SECRET_KEY');
const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET');
const STRIPE_PRO_PRICE_ID = defineSecret('STRIPE_PRO_PRICE_ID');

const FREE_MAX_AI_SCANS_PER_MONTH = 10;
const GEMINI_MODEL = 'gemini-4-hydrogen';

async function requireUid(authHeader?: string): Promise<string | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await authAdmin.verifyIdToken(token);
    return decoded.uid;
  } catch {
    return null;
  }
}

/**
 * Server-side Gemini 4 Vision bet-slip scanner with strict free-tier monthly quota (5/mo)
 * and unlimited access for VaultKeeper PRO users. Keeps GEMINI_API_KEY off the browser.
 */
export const scanBetSlip = onRequest(
  { cors: true, secrets: [GEMINI_API_KEY], maxInstances: 20 },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const uid = await requireUid(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Debes iniciar sesión para usar IA Visión.' });
      return;
    }

    const { imageBase64, mimeType, leagues } = (req.body ?? {}) as {
      imageBase64?: string;
      mimeType?: string;
      leagues?: string[];
    };
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Falta imageBase64.' });
      return;
    }

    const monthKey = new Date().toISOString().slice(0, 7);
    const userSnap = await db.doc(`users/${uid}`).get();
    const isPro = userSnap.exists && userSnap.data()?.plan === 'pro';

    const usageRef = db.doc(`users/${uid}/usage/${monthKey}`);
    const usageSnap = await usageRef.get();
    const used = Number(usageSnap.data()?.aiScans ?? 0);

    if (!isPro && used >= FREE_MAX_AI_SCANS_PER_MONTH) {
      res.status(402).json({
        code: 'PAYWALL_REQUIRED',
        error: `Alcanzaste el límite de ${FREE_MAX_AI_SCANS_PER_MONTH} escaneos IA gratis este mes.`,
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });
      const leaguesHint = Array.isArray(leagues) ? leagues.slice(0, 15).join(', ') : 'NBA, NFL, MLB, Soccer';
      const prompt = [
        'You are an expert sports betting slip parser. Analyze this bet slip screenshot and return ONLY valid JSON.',
        'Read green checkmark = Win, red X = Loss, open/clock = Pending. Extract all unique legs for parlays/SGPs.',
        `Known leagues: ${leaguesHint}.`,
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        input: [
          { type: 'text', text: prompt },
          { type: 'image', data: imageBase64, mime_type: mimeType || 'image/png' },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      });

      await usageRef.set(
        {
          aiScans: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      res.status(200).json({ rawText: interaction.output_text || '{}' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error interno de Gemini';
      res.status(502).json({ error: msg });
    }
  },
);

/**
 * Creates a Stripe Checkout Session for VaultKeeper PRO monthly subscription.
 */
export const createCheckoutSession = onRequest(
  { cors: true, secrets: [STRIPE_SECRET_KEY, STRIPE_PRO_PRICE_ID], maxInstances: 10 },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    const uid = await requireUid(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'No autorizado.' });
      return;
    }

    const { successUrl, cancelUrl } = (req.body ?? {}) as {
      successUrl?: string;
      cancelUrl?: string;
    };
    const userRecord = await authAdmin.getUser(uid);
    const stripe = new Stripe(STRIPE_SECRET_KEY.value());

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      client_reference_id: uid,
      customer_email: userRecord.email,
      line_items: [{ price: STRIPE_PRO_PRICE_ID.value(), quantity: 1 }],
      success_url: successUrl || 'https://vaultkeeper.bet/?upgrade=success',
      cancel_url: cancelUrl || 'https://vaultkeeper.bet/',
      metadata: { uid },
    });

    res.status(200).json({ url: session.url });
  },
);

/**
 * Stripe Webhook: promotes user to VaultKeeper PRO on checkout completion and downgrades on cancel.
 */
export const stripeWebhook = onRequest(
  { secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET], maxInstances: 10 },
  async (req, res) => {
    const sig = req.headers['stripe-signature'];
    if (typeof sig !== 'string') {
      res.status(400).send('Missing signature');
      return;
    }

    const stripe = new Stripe(STRIPE_SECRET_KEY.value());
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.rawBody, sig, STRIPE_WEBHOOK_SECRET.value());
    } catch {
      res.status(400).send('Invalid signature');
      return;
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const uid = session.client_reference_id || session.metadata?.uid;
      if (uid) {
        await db.doc(`users/${uid}`).set(
          {
            plan: 'pro',
            stripeCustomerId: String(session.customer || ''),
            subscriptionStatus: 'active',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }
    } else if (event.type === 'customer.subscription.deleted') {
      const sub = event.data.object as Stripe.Subscription;
      const customerId = String(sub.customer || '');
      if (customerId) {
        const snap = await db
          .collection('users')
          .where('stripeCustomerId', '==', customerId)
          .limit(1)
          .get();
        if (!snap.empty) {
          await snap.docs[0].ref.set(
            {
              plan: 'free',
              subscriptionStatus: 'canceled',
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
      }
    }

    res.status(200).json({ received: true });
  },
);
