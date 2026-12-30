import { auth, FUNCTIONS_BASE_URL } from './firebase';
import { getStoredReferral } from './telemetry';

async function postAuthedFunction<T>(
  endpoint: string,
  payload: Record<string, unknown>,
): Promise<T> {
  if (!FUNCTIONS_BASE_URL || !auth?.currentUser) {
    throw new Error('Inicia sesión en la nube para usar esta función.');
  }
  const idToken = await auth.currentUser.getIdToken();
  const res = await fetch(`${FUNCTIONS_BASE_URL}/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Error en el servidor (${res.status}).`);
  }
  return data;
}

export async function checkHandleAvailability(handle: string): Promise<{
  ok: true;
  handle: string;
  available: boolean;
  reason?: string;
}> {
  return postAuthedFunction('checkHandleAvailability', { handle });
}

export async function publishPublicBankroll(params: {
  bankrollId: string;
  handle: string;
  unitsOnly: boolean;
  unitValueOverride?: number;
  strictMode: boolean;
  displayName?: string;
}): Promise<{ url: string; snapshot: { handle: string; strictMode: boolean; strictLockedAt: string | null } }> {
  return postAuthedFunction('publishBankroll', params);
}

export async function unpublishPublicBankroll(handle: string): Promise<{ ok: true; handle: string }> {
  return postAuthedFunction('unpublishBankroll', { handle });
}

export async function syncPublicBankroll(bankrollId: string): Promise<{
  ok: true;
  synced: boolean;
  handle?: string;
}> {
  return postAuthedFunction('syncPublicBankroll', { bankrollId });
}

export async function verifyScannedBet(
  betId: string,
  scanReceiptId: string,
): Promise<{ ok: true; aiVerified: boolean; reason?: string }> {
  return postAuthedFunction('verifyScannedBet', { betId, scanReceiptId });
}

/**
 * Best-effort non-blocking call to record `?ref={handle}` and credit +5 bonus scans
 * to the referrer once email is verified and >= 1 bet is logged.
 */
export function claimReferralBonusSilently(): void {
  if (!FUNCTIONS_BASE_URL || !auth?.currentUser) return;
  const refHandle = getStoredReferral();
  void postAuthedFunction('claimReferralBonus', { refHandle }).catch(() => {
    // Never interrupt UX on referral sync errors
  });
}
