export const STORAGE_KEYS = {
  healthRecords: 'healthsync_health_records',
  appointments: 'healthsync_appointments',
  medications: 'healthsync_medications',
  doctorContacts: 'healthsync_doctor_contacts',
  symptoms: 'healthsync_symptoms',
} as const;

export function loadFromStorage<T>(key: keyof typeof STORAGE_KEYS, accountId?: string): T[] {
  try {
    const data = localStorage.getItem(storageKey(key, accountId));
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

export function saveToStorage<T>(key: keyof typeof STORAGE_KEYS, data: T[], accountId?: string): void {
  localStorage.setItem(storageKey(key, accountId), JSON.stringify(data));
}

function storageKey(key: keyof typeof STORAGE_KEYS, accountId?: string): string {
  return accountId === undefined ? STORAGE_KEYS[key] : `${STORAGE_KEYS[key]}:account:${encodeURIComponent(accountId)}`;
}
