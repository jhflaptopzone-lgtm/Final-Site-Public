/**
 * Resilient browser localStorage / sessionStorage helpers.
 * Prevents malformed JSON or QuotaExceededError (5MB limit) from throwing
 * uncaught exceptions inside React initializers or useEffect commit phases.
 */

const EXPENDABLE_STORAGE_KEYS = [
  'jhf_admin_full_backups',
  'jhf_admin_activity_logs',
  'jhf_admin_download_events',
  'jhf_admin_image_history',
];

export function safeReadJson<T>(
  key: string,
  fallback: T,
  validator?: (val: unknown) => val is T
): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (validator) {
      return validator(parsed) ? parsed : fallback;
    }
    if (Array.isArray(fallback) && !Array.isArray(parsed)) {
      return fallback;
    }
    if (
      fallback !== null &&
      typeof fallback === 'object' &&
      !Array.isArray(fallback) &&
      (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
    ) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function safeWriteJson(key: string, value: unknown): boolean {
  if (typeof window === 'undefined') return false;
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return false;
  }

  try {
    window.localStorage.setItem(key, serialized);
    return true;
  } catch {
    // QuotaExceededError recovery: free space from expendable/IndexedDB-mirrored caches
    try {
      for (const expendable of EXPENDABLE_STORAGE_KEYS) {
        if (expendable !== key) {
          window.localStorage.removeItem(expendable);
        }
      }
      if (key === 'jhf_admin_full_backups') {
        // Backups live safely in IndexedDB vault; skip oversized localStorage mirror cleanly
        window.localStorage.removeItem('jhf_admin_full_backups');
        return false;
      }
      window.localStorage.setItem(key, serialized);
      return true;
    } catch {
      return false;
    }
  }
}

export function safeReadSessionJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function safeWriteSession(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore sessionStorage restrictions
  }
}
