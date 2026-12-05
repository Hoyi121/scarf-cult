export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export function createWebStorage(): KeyValueStorage {
  return {
    get(key: string): string | null {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key: string, value: string): void {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // storage full or unavailable: gameplay continues without persistence
      }
    },
  };
}

export function createWxStorage(wxApi: { getStorageSync?(key: string): string; setStorageSync?(key: string, value: string): void }): KeyValueStorage {
  return {
    get(key: string): string | null {
      try {
        const value = wxApi.getStorageSync?.(key);
        return typeof value === 'string' && value.length > 0 ? value : null;
      } catch {
        return null;
      }
    },
    set(key: string, value: string): void {
      try {
        wxApi.setStorageSync?.(key, value);
      } catch {
        // wx storage unavailable: fail silent by design
      }
    },
  };
}

export function readJson<T>(storage: KeyValueStorage, key: string, fallback: T): T {
  try {
    const raw = storage.get(key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(storage: KeyValueStorage, key: string, value: unknown): void {
  try {
    storage.set(key, JSON.stringify(value));
  } catch {
    // malformed or oversized state must never crash the game
  }
}
