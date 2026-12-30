import { createHash, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { GoogleGenAI } from '@google/genai';
import Stripe from 'stripe';
import { applyBillingEvent } from './billing';
import {
  cascadeDeletePublicBankrollsService,
  checkHandleAvailabilityService,
  publishBankrollService,
  recordAndClaimReferralBonusService,
  REFERRAL_MONTHLY_CAP_SCANS,
  SCAN_RECEIPT_TTL_MS,
  syncPublicBankrollService,
  unpublishBankrollService,
  verifyScannedBetService,
} from './publicBankrollService';

initializeApp();
const db = getFirestore();
const authAdmin = getAuth();

const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const STRIPE_SECRET_KEY = defineSecret('STRIPE_SECRET_KEY');
const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET');
const STRIPE_PRO_PRICE_ID = defineSecret('STRIPE_PRO_PRICE_ID');
const STRIPE_PRO_ANNUAL_PRICE_ID = defineSecret('STRIPE_PRO_ANNUAL_PRICE_ID');

const FREE_WELCOME_SCANS_PER_MONTH = 10;
const FREE_RECURRING_SCANS_PER_MONTH = 3;
const FREE_WELCOME_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const FREE_UNVERIFIED_TRIAL_SCANS = 2;
const PRO_FAIR_USE_SCANS_PER_MONTH = 500;
const BURST_WINDOW_MS = 15_000;
const BURST_MAX_SCANS = 6;

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  'burnermail.io',
  'dispostable.com',
  'emailondeck.com',
  'fakeinbox.com',
  'fakemailgenerator.com',
  'getairmail.com',
  'getnada.com',
  'grr.la',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'inboxbear.com',
  'jetable.org',
  'mailcatch.com',
  'maildrop.cc',
  'mailexpire.com',
  'mailinator.com',
  'mailnesia.com',
  'mailnull.com',
  'mailsac.com',
  'mintemail.com',
  'mohmal.com',
  'mytemp.email',
  'nada.email',
  'pokemail.net',
  'sharklasers.com',
  'spam4.me',
  'spamgourmet.com',
  'temp-mail.io',
  'temp-mail.org',
  'tempail.com',
  'tempmail.com',
  'tempmail.net',
  'tempmail.org',
  'tempmailo.com',
  'tempr.email',
  'throwawaymail.com',
  'trashmail.com',
  'trashmail.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
]);

function isDisposableEmail(email?: string | null): boolean {
  if (!email || typeof email !== 'string') return false;
  const atIdx = email.lastIndexOf('@');
  if (atIdx < 0) return false;
  const domain = email.slice(atIdx + 1).trim().toLowerCase();
  if (!domain) return false;
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) return true;
  }
  return false;
}
const SLIP_JSON_SCHEMA = {
  type: 'object',
  properties: {
    sportsbook: {
      type: 'string',
      description:
        'Sportsbook name if visible (e.g. Bet365, Caliente, Novibet, Betano, Stake, PlayDoIt, Draftea, Codere, DraftKings, FanDuel).',
    },
    league: {
      type: 'string',
      description:
        'League inferred from teams, players, or sport icons (NBA, NFL, MLB, NHL, Soccer, NCAAM, NCAAF, UFC, Tennis). Use NCAAM for college basketball.',
    },
    betType: {
      type: 'string',
      enum: ['Moneyline', 'Spread', 'Total', 'Prop', 'Future'],
    },
    betCategory: {
      type: 'string',
      enum: ['Straight', 'Parlay', 'Teaser'],
    },
    isSgp: {
      type: 'boolean',
      description: 'True if Same Game Parlay / Creador de Apuestas / Crear Apuesta.',
    },
    team: {
      type: 'string',
      description:
        'Team name for a straight bet, or concise summary title for a parlay/SGP.',
    },
    betAmount: {
      type: 'number',
      description: 'Stake / wager risked ("Importe", "Apuesta", "Stake"), NOT payout.',
    },
    odds: {
      type: 'number',
      description:
        'Overall American odds as integer (e.g. +205 -> 205, -110 -> -110). Convert decimal odds to American integers.',
    },
    result: {
      type: 'string',
      enum: ['Win', 'Loss', 'Push', 'Pending'],
      description:
        'Overall status from icons/text: green checkmark = Win, red X = Loss, void/push = Push, open/clock = Pending.',
    },
    betDate: {
      type: 'string',
      description: 'Date in YYYY-MM-DD if visible on the slip.',
    },
    spread: { type: 'number' },
    total: { type: 'number' },
    overUnder: { type: 'string', enum: ['Over', 'Under'] },
    player: { type: 'string' },
    propTarget: { type: 'string' },
    legs: {
      type: 'array',
      description:
        'Individual selections ONLY when the ticket has 2+ selections (Parlay or SGP). Return empty array [] for a single straight bet. Never duplicate a leg.',
      items: {
        type: 'object',
        properties: {
          matchup: { type: 'string' },
          selection: { type: 'string' },
          odds: { type: 'number' },
          result: {
            type: 'string',
            enum: ['Win', 'Loss', 'Push', 'Pending'],
          },
        },
        required: ['matchup', 'selection', 'result'],
      },
    },
  },
  required: ['betCategory', 'isSgp', 'result', 'legs'],
};
const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
] as const;
const MAX_IMAGE_BASE64_CHARS = 11_000_000; // ~8 MB binary image
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const ALLOWED_ORIGINS = [
  'https://vaultkeeper.bet',
  'https://www.vaultkeeper.bet',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];
const ALLOWED_ORIGIN_SET = new Set(ALLOWED_ORIGINS);

function resolveSafeRedirectUrl(candidate: unknown, fallback: string): string {
  if (typeof candidate !== 'string' || !candidate.trim()) return fallback;
  try {
    const parsed = new URL(candidate.trim());
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      ALLOWED_ORIGIN_SET.has(parsed.origin)
    ) {
      return parsed.toString();
    }
  } catch {
    // invalid URL -> fall back to trusted default
  }
  return fallback;
}

function sanitizeLeaguesHint(leagues: unknown): string {
  if (!Array.isArray(leagues)) return 'NBA, NFL, MLB, Soccer';
  const cleaned = leagues
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.replace(/[\r\n\t]/g, ' ').trim().slice(0, 30))
    .filter(Boolean)
    .slice(0, 15);
  return cleaned.length > 0 ? cleaned.join(', ') : 'NBA, NFL, MLB, Soccer';
}

async function requireDecodedToken(authHeader?: string): Promise<DecodedIdToken | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    return await authAdmin.verifyIdToken(token);
  } catch {
    return null;
  }
}

async function requireUid(authHeader?: string): Promise<string | null> {
  const decoded = await requireDecodedToken(authHeader);
  return decoded ? decoded.uid : null;
}

/**
 * Server-side Gemini 4 Vision bet-slip scanner with strict free-tier monthly quota
 * and unlimited access for VaultKeeper PRO users. Keeps GEMINI_API_KEY off the browser.
 */
export const scanBetSlip = onRequest(
  { cors: ALLOWED_ORIGINS, secrets: [GEMINI_API_KEY], maxInstances: 20, timeoutSeconds: 90 },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const decoded = await requireDecodedToken(req.headers.authorization);
    if (!decoded) {
      res.status(401).json({ error: 'Debes iniciar sesión para escanear boletos.' });
      return;
    }
    const uid = decoded.uid;

    if (isDisposableEmail(decoded.email)) {
      res.status(403).json({
        code: 'DISPOSABLE_EMAIL_NOT_ALLOWED',
        error:
          'Los correos temporales no están permitidos para usar el escáner. Inicia sesión con un correo real o con Google.',
      });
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
    if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
      res.status(413).json({ error: 'La imagen es demasiado grande (máximo 8 MB).' });
      return;
    }

    const safeMimeType =
      typeof mimeType === 'string' && ALLOWED_IMAGE_MIME_TYPES.has(mimeType.toLowerCase())
        ? mimeType.toLowerCase()
        : 'image/png';

    const nowMs = Date.now();
    const monthKey = new Date(nowMs).toISOString().slice(0, 7);
    const userRef = db.doc(`users/${uid}`);
    const usageRef = db.doc(`users/${uid}/usage/${monthKey}`);

    // Fallback creation timestamp from Firebase Auth metadata in case users/{uid} hasn't written yet
    let authCreatedAtMs: number | null = null;
    try {
      const preUserSnap = await userRef.get();
      const preTs = preUserSnap.data()?.createdAt as { toMillis?: () => number } | undefined;
      if (!preTs || typeof preTs.toMillis !== 'function') {
        const authUser = await authAdmin.getUser(uid);
        const parsed = Date.parse(authUser.metadata.creationTime || '');
        if (Number.isFinite(parsed)) authCreatedAtMs = parsed;
      }
    } catch {
      // Non-fatal; transaction will default cleanly
    }

    const isEmailVerified =
      decoded.email_verified === true ||
      decoded.firebase?.sign_in_provider === 'google.com';

    // Atomically check anti-abuse locks & reserve monthly quota before invoking Gemini.
    let reserved = false;
    type QuotaGateOutcome =
      | { ok: true }
      | {
          ok: false;
          status: number;
          code:
            | 'PAYWALL_REQUIRED'
            | 'EMAIL_VERIFICATION_REQUIRED'
            | 'RATE_LIMITED'
            | 'FAIR_USE_LIMIT_REACHED';
          error: string;
        };

    try {
      const outcome = await db.runTransaction<QuotaGateOutcome>(async (tx) => {
        const [userSnap, usageSnap] = await Promise.all([tx.get(userRef), tx.get(usageRef)]);
        const isPro = userSnap.exists && userSnap.data()?.plan === 'pro';
        const usageData = usageSnap.data() ?? {};
        const used = Number(usageData.aiScans ?? 0);

        // Lock C: Sliding-window burst protection (allows PRO 5-ticket batch, blocks bot floods)
        const prevWindowStart = Number(usageData.burstWindowStartMs ?? 0);
        const prevBurstCount = Number(usageData.burstCount ?? 0);
        const inSameWindow = prevWindowStart > 0 && nowMs - prevWindowStart < BURST_WINDOW_MS;
        const nextBurstCount = inSameWindow ? prevBurstCount + 1 : 1;
        const nextWindowStart = inSameWindow ? prevWindowStart : nowMs;

        if (inSameWindow && prevBurstCount >= BURST_MAX_SCANS) {
          return {
            ok: false,
            status: 429,
            code: 'RATE_LIMITED',
            error: 'Demasiados escaneos seguidos. Espera unos segundos e intenta de nuevo.',
          };
        }

        if (isPro) {
          if (used >= PRO_FAIR_USE_SCANS_PER_MONTH) {
            return {
              ok: false,
              status: 429,
              code: 'FAIR_USE_LIMIT_REACHED',
              error: `Alcanzaste el tope mensual de uso justo PRO (${PRO_FAIR_USE_SCANS_PER_MONTH} boletos/mes). Contáctanos en soporte si necesitas ampliar tu cuenta.`,
            };
          }
        } else {
          const rawCreated = userSnap.data()?.createdAt as { toMillis?: () => number } | undefined;
          const createdAtMs =
            rawCreated && typeof rawCreated.toMillis === 'function'
              ? rawCreated.toMillis()
              : authCreatedAtMs;
          const isWelcome =
            createdAtMs == null ||
            !Number.isFinite(createdAtMs) ||
            nowMs - createdAtMs <= FREE_WELCOME_WINDOW_MS;
          const baseFreeLimit = isWelcome
            ? FREE_WELCOME_SCANS_PER_MONTH
            : FREE_RECURRING_SCANS_PER_MONTH;
          const referralBonus = Math.min(
            REFERRAL_MONTHLY_CAP_SCANS,
            Math.max(0, Number(usageData.referralBonusScans ?? 0)),
          );
          const freeLimit = baseFreeLimit + referralBonus;

          if (used >= freeLimit) {
            return {
              ok: false,
              status: 402,
              code: 'PAYWALL_REQUIRED',
              error: `Alcanzaste tu límite de ${freeLimit} escaneos gratis de este mes. Pasa a PRO para escaneos ilimitados o registra tu apuesta manualmente gratis.`,
            };
          }

          // Lock B: Require verified email starting from the 3rd free scan
          if (used >= FREE_UNVERIFIED_TRIAL_SCANS && !isEmailVerified) {
            return {
              ok: false,
              status: 403,
              code: 'EMAIL_VERIFICATION_REQUIRED',
              error:
                'Verifica tu correo electrónico para desbloquear el resto de tus escaneos gratis.',
            };
          }
        }

        tx.set(
          usageRef,
          {
            aiScans: FieldValue.increment(1),
            burstWindowStartMs: nextWindowStart,
            burstCount: nextBurstCount,
            lastScanAtMs: nowMs,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        return { ok: true };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({
          code: outcome.code,
          error: outcome.error,
        });
        return;
      }
      reserved = true;
    } catch (err) {
      console.error('scanBetSlip quota transaction error:', err);
      res.status(500).json({ error: 'No se pudo verificar tu cuota de escaneos.' });
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value().trim() });
      const leaguesHint = sanitizeLeaguesHint(leagues);
      const currentYear = new Date().getUTCFullYear();
      const prompt = [
        'You are an expert sports betting slip parser for Mexican, LATAM, and US sportsbooks (PlayDoIt, Caliente, Novibet, Bet365, Betano, Stake, Codere, DraftKings, FanDuel).',
        'Analyze this bet slip screenshot and return ONLY valid JSON matching the schema.',
        'Rules:',
        '1. Overall `result`: GANADO / GANADORAS / green checkmark = "Win"; PERDIDO / PERDEDOR / PERDEDORA / red X = "Loss"; ANULADO / NULA / gray minus icon / payout equals stake = "Push"; open / clock / "Ganancia potencial" = "Pending". Ignore "PA" (Pago Anticipado) badges when the header says PERDIDO.',
        '2. `league`: infer from teams, players, or sport icons (NBA, NFL, MLB, NHL, Soccer, NCAAM, NCAAF, UFC, Tennis). Use "NCAAM" for college men\'s basketball.',
        '3. Comma decimals: convert Spanish comma decimals to standard dot numbers ("Menos de 4,5" -> total: 4.5, overUnder: "Under"; "DEN Broncos (-6,5)" -> spread: -6.5; "(-11,0)" -> spread: -11).',
        '4. Multi-leg tickets ("Parlay", "SGP", "Apuesta Combinada", "Acumulador", "Creador de Apuestas"): put EVERY unique selection into `legs[]` with its matchup (without trailing game scores like "35:14" or "4:3"), selection, leg odds, and leg status, and set `betCategory` to "Parlay" (including for SGPs!). Do NOT repeat or duplicate any leg.',
        '5. Single straight bets: set `legs` to an empty array `[]`, and set `team` to the picked team (or full matchup on game Totals).',
        '6. Top-level `odds`: MUST be the overall ticket American odds (e.g. PlayDoIt bottom "Momios +193" -> 193, "Momios -101" -> -101, "Momios +1230" -> 1230), NOT a single leg\'s odds. Convert decimal odds to American integers.',
        '7. `betAmount`: MUST be the stake/wager risked ("Apuesta total", "Importe", "Importe del retiro de fondo", "Stake"), NEVER "Ganancia Total" or "Ganadoras".',
        `8. \`betDate\`: use the ticket placement date (e.g. footer timestamp next to "ID:") in YYYY-MM-DD. If only DD/MM is shown without year, use year ${currentYear}.`,
        `Known leagues in this tracker: ${leaguesHint}.`,
      ].join('\n');

      // Cap total fallback cascade to 2 models / 25s deadline; fast-fail 429 so client drops to local fallback quickly
      const modelsToTry = [GEMINI_MODEL, GEMINI_FALLBACK_MODELS[0]];
      const cascadeStartedAt = Date.now();
      const CASCADE_DEADLINE_MS = 25_000;
      let rawOutputText = '';
      let lastModelErr: unknown = null;

      for (const candidateModel of modelsToTry) {
        const remainingMs = CASCADE_DEADLINE_MS - (Date.now() - cascadeStartedAt);
        if (remainingMs < 3_000) break;
        try {
          const interaction = await ai.interactions.create(
            {
              model: candidateModel,
              store: false,
              generation_config: {
                thinking_level: 'low',
              },
              input: [
                { type: 'text', text: prompt },
                { type: 'image', data: imageBase64, mime_type: safeMimeType },
              ],
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: SLIP_JSON_SCHEMA,
              },
            },
            {
              timeout_ms: Math.min(14_000, remainingMs),
              retries: { strategy: 'none' },
            },
          );
          rawOutputText = (interaction.output_text || '').trim();
          if (rawOutputText) break;
        } catch (modelErr) {
          lastModelErr = modelErr;
          const status =
            (modelErr as { status?: number; statusCode?: number })?.status ??
            (modelErr as { statusCode?: number })?.statusCode;
          const msg = modelErr instanceof Error ? modelErr.message : String(modelErr);
          if (status === 429) {
            console.warn(`scanBetSlip 429 rate-limit on ${candidateModel}; fast-failing to client fallback.`);
            throw modelErr;
          }
          const isTransient =
            status === 500 ||
            status === 502 ||
            status === 503 ||
            status === 504 ||
            /503|timeout|high demand|service_unavailable|aborted/i.test(msg);
          console.warn(`scanBetSlip model ${candidateModel} failed (transient=${isTransient}):`, msg);
          if (!isTransient) throw modelErr;
        }
      }

      if (!rawOutputText) {
        throw lastModelErr ?? new Error('Empty response from Gemini Vision models');
      }

      // Mint a short-lived server-only scanReceipt so `verifyScannedBet` can attest provenance without client spoofing
      let scanReceiptId: string | undefined;
      try {
        const parsedSlip = JSON.parse(rawOutputText) as {
          odds?: number;
          betAmount?: number;
          result?: string;
          betDate?: string;
          sportsbook?: string;
        };
        const imageSha256 = createHash('sha256').update(imageBase64).digest('hex');
        scanReceiptId = randomUUID();
        const receiptNow = Date.now();
        await db.doc(`users/${uid}/scanReceipts/${scanReceiptId}`).set({
          imageSha256,
          extracted: {
            odds: typeof parsedSlip.odds === 'number' ? parsedSlip.odds : null,
            betAmount: typeof parsedSlip.betAmount === 'number' ? parsedSlip.betAmount : null,
            result: typeof parsedSlip.result === 'string' ? parsedSlip.result : null,
            betDate: typeof parsedSlip.betDate === 'string' ? parsedSlip.betDate : null,
            sportsbook: typeof parsedSlip.sportsbook === 'string' ? parsedSlip.sportsbook.slice(0, 60) : null,
          },
          consumed: false,
          createdAtMs: receiptNow,
          expiresAtMs: receiptNow + SCAN_RECEIPT_TTL_MS,
          createdAt: FieldValue.serverTimestamp(),
        });
      } catch (receiptErr) {
        console.warn('scanBetSlip receipt creation skipped:', receiptErr);
      }

      res.status(200).json({ rawText: rawOutputText, ...(scanReceiptId ? { scanReceiptId } : {}) });
    } catch (err) {
      console.error('scanBetSlip Gemini error:', err);
      if (reserved) {
        try {
          await usageRef.set(
            {
              aiScans: FieldValue.increment(-1),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        } catch (rollbackErr) {
          console.error('scanBetSlip quota rollback error:', rollbackErr);
        }
      }
      res.status(502).json({ error: 'No se pudo leer el boleto automáticamente. Intenta de nuevo o captúralo manual.' });
    }
  },
);

/**
 * Creates a Stripe Checkout Session for VaultKeeper PRO (monthly or annual subscription).
 */
export const createCheckoutSession = onRequest(
  {
    cors: ALLOWED_ORIGINS,
    secrets: [STRIPE_SECRET_KEY, STRIPE_PRO_PRICE_ID, STRIPE_PRO_ANNUAL_PRICE_ID],
    maxInstances: 10,
  },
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

    const { successUrl, cancelUrl, interval } = (req.body ?? {}) as {
      successUrl?: string;
      cancelUrl?: string;
      interval?: string;
    };
    const billingInterval: 'month' | 'year' = interval === 'year' ? 'year' : 'month';
    const priceId =
      billingInterval === 'year'
        ? STRIPE_PRO_ANNUAL_PRICE_ID.value().trim()
        : STRIPE_PRO_PRICE_ID.value().trim();

    if (!priceId || !priceId.startsWith('price_')) {
      res.status(503).json({
        error:
          billingInterval === 'year'
            ? 'El plan anual no está disponible temporalmente. Prueba el plan mensual.'
            : 'El plan mensual no está configurado.',
      });
      return;
    }

    const safeSuccessUrl = resolveSafeRedirectUrl(
      successUrl,
      'https://vaultkeeper.bet/?upgrade=success',
    );
    const safeCancelUrl = resolveSafeRedirectUrl(cancelUrl, 'https://vaultkeeper.bet/');

    try {
      const userRecord = await authAdmin.getUser(uid);
      const stripe = new Stripe(STRIPE_SECRET_KEY.value());

      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        client_reference_id: uid,
        customer_email: userRecord.email,
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: safeSuccessUrl,
        cancel_url: safeCancelUrl,
        metadata: { uid, interval: billingInterval },
      });

      res.status(200).json({ url: session.url });
    } catch (err) {
      console.error('createCheckoutSession error:', err);
      res.status(502).json({ error: 'No se pudo iniciar el pago con Stripe.' });
    }
  },
);

/**
 * Stripe Webhook: promotes user to VaultKeeper PRO on paid checkout completion,
 * syncs subscription status changes, and downgrades on cancel/non-payment.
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

    try {
      const outcome = await applyBillingEvent(db, stripe, event, FieldValue.serverTimestamp());
      res.status(200).json({ received: true, outcome });
    } catch (error) {
      console.error('stripeWebhook', event.id, error);
      res.status(500).send('Retry later');
    }
  },
);

/**
 * Creates a Stripe Billing Portal session so PRO users can self-manage or cancel subscriptions.
 */
export const createPortalSession = onRequest(
  { cors: ALLOWED_ORIGINS, secrets: [STRIPE_SECRET_KEY], maxInstances: 10 },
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

    try {
      const userSnap = await db.doc(`users/${uid}`).get();
      const customerId = String(userSnap.data()?.stripeCustomerId || '').trim();
      if (!customerId) {
        res.status(404).json({ error: 'No encontramos una suscripción activa asociada a tu cuenta.' });
        return;
      }

      const { returnUrl } = (req.body ?? {}) as { returnUrl?: string };
      const safeReturnUrl = resolveSafeRedirectUrl(returnUrl, 'https://vaultkeeper.bet/');
      const stripe = new Stripe(STRIPE_SECRET_KEY.value());
      const portal = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: safeReturnUrl,
      });
      res.status(200).json({ url: portal.url });
    } catch (err) {
      console.error('createPortalSession error:', err);
      res.status(502).json({ error: 'No se pudo abrir el portal de suscripción.' });
    }
  },
);

/**
 * Self-service account deletion: cancels active Stripe subscriptions FIRST (so no orphan billing
 * can happen), then recursively deletes Firestore user data and removes the Firebase Auth record.
 */
export const deleteMyAccount = onRequest(
  { cors: ALLOWED_ORIGINS, secrets: [STRIPE_SECRET_KEY], maxInstances: 10 },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    const decoded = await requireDecodedToken(req.headers.authorization);
    if (!decoded) {
      res.status(401).json({ error: 'No autorizado.' });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const authAgeSec = nowSec - (decoded.auth_time ?? 0);
    if (authAgeSec > 900) {
      res.status(403).json({
        code: 'REAUTH_REQUIRED',
        error: 'Por seguridad, cierra sesión y vuelve a iniciar sesión para eliminar tu cuenta.',
      });
      return;
    }

    const uid = decoded.uid;
    const userRef = db.doc(`users/${uid}`);

    try {
      const userSnap = await userRef.get();
      const customerId = String(userSnap.data()?.stripeCustomerId || '').trim();
      if (customerId) {
        const stripe = new Stripe(STRIPE_SECRET_KEY.value());
        const subs = await stripe.subscriptions.list({ customer: customerId, limit: 20 });
        const cancelable = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete']);
        for (const sub of subs.data) {
          if (cancelable.has(sub.status)) {
            await stripe.subscriptions.cancel(sub.id);
          }
        }
      }
    } catch (err) {
      console.error('deleteMyAccount Stripe cancellation error:', err);
      res.status(502).json({
        error:
          'No pudimos cancelar tu suscripción automáticamente. Intenta de nuevo o escribe a soporte@vaultkeeper.bet.',
      });
      return;
    }

    try {
      await cascadeDeletePublicBankrollsService(db, uid, Date.now(), FieldValue.serverTimestamp());
      await db.collection('stripe_links').doc(uid).delete();
      await db.recursiveDelete(userRef);
      await authAdmin.deleteUser(uid);
      res.status(200).json({ deleted: true });
    } catch (err) {
      console.error('deleteMyAccount cleanup error:', err);
      res.status(500).json({ error: 'No se pudo completar la eliminación de tu cuenta.' });
    }
  },
);

/**
 * Checks whether a public bankroll handle is valid and available.
 */
export const checkHandleAvailability = onRequest(
  { cors: ALLOWED_ORIGINS, maxInstances: 10 },
  async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    const uid = await requireUid(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'No autorizado.' });
      return;
    }
    const rawHandle =
      req.method === 'GET'
        ? String(req.query.handle ?? '')
        : String(((req.body ?? {}) as { handle?: string }).handle ?? '');
    try {
      const result = await checkHandleAvailabilityService(db, rawHandle);
      if (!result.ok) {
        res.status(result.status).json({ code: result.code, error: result.error });
        return;
      }
      res.status(200).json(result);
    } catch (err) {
      console.error('checkHandleAvailability error:', err);
      res.status(500).json({ error: 'No se pudo verificar el alias.' });
    }
  },
);

/**
 * Publishes or updates a bounded (<40 KB) public bankroll snapshot and optional irreversible Strict Mode lock.
 */
export const publishBankroll = onRequest(
  { cors: ALLOWED_ORIGINS, maxInstances: 10 },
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
    const body = (req.body ?? {}) as {
      bankrollId?: string;
      handle?: string;
      unitsOnly?: boolean;
      unitValueOverride?: number;
      strictMode?: boolean;
      displayName?: string;
    };
    try {
      const result = await publishBankrollService(db, {
        uid,
        bankrollId: String(body.bankrollId ?? 'default'),
        handle: String(body.handle ?? ''),
        unitsOnly: body.unitsOnly !== false,
        unitValueOverride: typeof body.unitValueOverride === 'number' ? body.unitValueOverride : undefined,
        strictMode: Boolean(body.strictMode),
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        serverTimestamp: FieldValue.serverTimestamp(),
      });
      if (!result.ok) {
        res.status(result.status).json({ code: result.code, error: result.error });
        return;
      }
      res.status(200).json({ url: result.url, snapshot: result.snapshot });
    } catch (err) {
      console.error('publishBankroll error:', err);
      res.status(500).json({ error: 'No se pudo publicar tu Bankroll.' });
    }
  },
);

/**
 * Pauses a public bankroll (renders private state while reserving the handle for its owner).
 */
export const unpublishBankroll = onRequest(
  { cors: ALLOWED_ORIGINS, maxInstances: 10 },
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
    const handle = String(((req.body ?? {}) as { handle?: string }).handle ?? '');
    try {
      const result = await unpublishBankrollService(db, uid, handle);
      if (!result.ok) {
        res.status(result.status).json({ code: result.code, error: result.error });
        return;
      }
      res.status(200).json(result);
    } catch (err) {
      console.error('unpublishBankroll error:', err);
      res.status(500).json({ error: 'No se pudo pausar tu Bankroll público.' });
    }
  },
);

/**
 * Rate-limited (10s) refresh of an active public bankroll projection after bet changes.
 */
export const syncPublicBankroll = onRequest(
  { cors: ALLOWED_ORIGINS, maxInstances: 10 },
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
    const bankrollId = String(((req.body ?? {}) as { bankrollId?: string }).bankrollId ?? 'default');
    try {
      const result = await syncPublicBankrollService(db, uid, bankrollId);
      if (!result.ok) {
        res.status(result.status).json({ code: result.code, error: result.error });
        return;
      }
      res.status(200).json(result);
    } catch (err) {
      console.error('syncPublicBankroll error:', err);
      res.status(500).json({ error: 'No se pudo actualizar tu Bankroll público.' });
    }
  },
);

/**
 * Atomically verifies a saved bet against its server-issued scanReceipt and stamps `aiVerified: true` on exact match.
 */
export const verifyScannedBet = onRequest(
  { cors: ALLOWED_ORIGINS, maxInstances: 10 },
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
    const body = (req.body ?? {}) as { betId?: string; scanReceiptId?: string };
    try {
      const result = await verifyScannedBetService(db, {
        uid,
        betId: String(body.betId ?? ''),
        scanReceiptId: String(body.scanReceiptId ?? ''),
        serverTimestamp: FieldValue.serverTimestamp(),
      });
      if (!result.ok) {
        res.status(result.status).json({ code: result.code, error: result.error });
        return;
      }
      res.status(200).json(result);
    } catch (err) {
      console.error('verifyScannedBet error:', err);
      res.status(500).json({ error: 'No se pudo verificar el recibo de escaneo.' });
    }
  },
);

/**
 * Records first-touch `?ref={handle}` referral and credits +5 free AI scans (cap +25/month)
 * once the referred user has verified email and saved >= 1 bet.
 */
export const claimReferralBonus = onRequest(
  { cors: ALLOWED_ORIGINS, maxInstances: 10 },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    const decoded = await requireDecodedToken(req.headers.authorization);
    if (!decoded) {
      res.status(401).json({ error: 'No autorizado.' });
      return;
    }
    const body = (req.body ?? {}) as { refHandle?: string | null };
    const isEmailVerified =
      decoded.email_verified === true ||
      decoded.firebase?.sign_in_provider === 'google.com';
    try {
      const result = await recordAndClaimReferralBonusService(db, {
        uid: decoded.uid,
        emailVerified: isEmailVerified,
        isDisposable: isDisposableEmail(decoded.email),
        refHandle: body.refHandle ?? null,
        serverTimestamp: FieldValue.serverTimestamp(),
      });
      res.status(200).json(result);
    } catch (err) {
      console.error('claimReferralBonus error:', err);
      res.status(500).json({ error: 'No se pudo procesar el bono de referido.' });
    }
  },
);
