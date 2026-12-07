/** Return a per-account browser key while preserving the existing guest key. */
export function scopedLocalStorageKey(key: string, userId: string | null) {
  return userId ? `${key}:user:${encodeURIComponent(userId)}` : key;
}
