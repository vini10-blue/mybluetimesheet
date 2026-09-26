/** localStorage helpers that never throw (private mode, quota, disabled). */
export function safeGetItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // eslint-disable-next-line no-console
    console.warn(`[storage] could not write "${key}".`);
    return false;
  }
}
