import { describe, expect, it } from 'vitest';
import { AUTH_SESSION_HINT_KEY, hasAuthSessionHint, setAuthSessionHint } from '../authSessionHint';

describe('authSessionHint', () => {
  it('stores and clears the session hint flag cleanly', () => {
    const map = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    };

    expect(hasAuthSessionHint(fakeStorage)).toBe(false);
    setAuthSessionHint(true, fakeStorage);
    expect(map.get(AUTH_SESSION_HINT_KEY)).toBe('1');
    expect(hasAuthSessionHint(fakeStorage)).toBe(true);

    setAuthSessionHint(false, fakeStorage);
    expect(hasAuthSessionHint(fakeStorage)).toBe(false);
  });

  it('never throws and returns false when localStorage throws SecurityError', () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };

    expect(() => setAuthSessionHint(true, throwingStorage)).not.toThrow();
    expect(() => setAuthSessionHint(false, throwingStorage)).not.toThrow();
    expect(hasAuthSessionHint(throwingStorage)).toBe(false);
    expect(hasAuthSessionHint(null)).toBe(false);
  });
});
