// Versioned localStorage. Every access is wrapped: private mode or a full disk must never crash the game.

export const STORAGE_KEY = "last-ball-legends:v2";
const V1_KEY = "last-ball-legends:v1";

export function readJSON<T>(key: string = STORAGE_KEY): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeJSON(value: unknown, key: string = STORAGE_KEY): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string = STORAGE_KEY) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** v1 saved per-level best scores; we fold the best into career stats once. */
export interface V1Save {
  unlocked?: number;
  best?: Record<string, number>;
  bestOverall?: number;
  muted?: boolean;
}

export function readV1(): V1Save | null {
  return readJSON<V1Save>(V1_KEY);
}
