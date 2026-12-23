export const AUTH_SESSION_HINT_KEY = 'vk_auth_hint';

type ReadStorage = Pick<Storage, 'getItem'> | null | undefined;
type WriteStorage = Pick<Storage, 'setItem' | 'removeItem'> | null | undefined;

function getDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function hasAuthSessionHint(storage?: ReadStorage): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return false;
  try {
    return target.getItem(AUTH_SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAuthSessionHint(active: boolean, storage?: WriteStorage): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return;
  try {
    if (active) {
      target.setItem(AUTH_SESSION_HINT_KEY, '1');
    } else {
      target.removeItem(AUTH_SESSION_HINT_KEY);
    }
  } catch {
    // Ignore restricted/private-mode storage failures
  }
}
