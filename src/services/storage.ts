const STORAGE_KEYS = {
  healthRecords: 'healthsync_health_records',
  appointments: 'healthsync_appointments',
  medications: 'healthsync_medications',
  doctorContacts: 'healthsync_doctor_contacts',
  symptoms: 'healthsync_symptoms',
} as const;

export function loadFromStorage<T>(key: keyof typeof STORAGE_KEYS): T[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS[key]);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

export function saveToStorage<T>(key: keyof typeof STORAGE_KEYS, data: T[]): void {
  localStorage.setItem(STORAGE_KEYS[key], JSON.stringify(data));
}
