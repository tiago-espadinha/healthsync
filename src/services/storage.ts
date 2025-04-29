export const STORAGE_KEYS = {
  healthRecords: 'healthsync_health_records',
  appointments: 'healthsync_appointments',
  medications: 'healthsync_medications',
  doctorContacts: 'healthsync_doctor_contacts',
  symptoms: 'healthsync_symptoms',
  visits: 'healthsync_visits',
  routines: 'healthsync_routines',
  targets: 'healthsync_targets',
  emergencyCard: 'healthsync_emergency_card',
  checkups: 'healthsync_checkups',
} as const;

/** Throws on unreadable data, so a caller can avoid overwriting it. */
export function readFromStorage<T>(key: keyof typeof STORAGE_KEYS, accountId?: string): T[] {
  const data = localStorage.getItem(storageKey(key, accountId));
  if (data === null) return [];
  const rows: unknown = JSON.parse(data);
  if (!Array.isArray(rows)) throw new Error('Stored data is not a list.');
  return rows as T[];
}

export function saveToStorage<T>(key: keyof typeof STORAGE_KEYS, data: T[], accountId?: string): void {
  localStorage.setItem(storageKey(key, accountId), JSON.stringify(data));
}

export function storageKey(key: keyof typeof STORAGE_KEYS, accountId?: string): string {
  return accountId === undefined ? STORAGE_KEYS[key] : `${STORAGE_KEYS[key]}:account:${encodeURIComponent(accountId)}`;
}

/** What this browser keeps for one account, by kind. Text that cannot be read as JSON is kept as it is. */
export function accountStorage(accountId: string): Record<string, unknown> {
  const kept = (Object.keys(STORAGE_KEYS) as (keyof typeof STORAGE_KEYS)[]).flatMap((key) => {
    const text = localStorage.getItem(storageKey(key, accountId));
    if (text === null) return [];
    try {
      return [[key, JSON.parse(text)]];
    } catch {
      return [[key, text]];
    }
  });
  return Object.fromEntries(kept);
}

/** Removes what this browser keeps for one account; guest entries stay. */
export function removeAccountFromStorage(accountId: string): void {
  for (const key of Object.keys(STORAGE_KEYS) as (keyof typeof STORAGE_KEYS)[]) {
    localStorage.removeItem(storageKey(key, accountId));
  }
}
