import type { Page } from '@playwright/test';

/** Guest records of every kind, so screens are checked with content and not only when empty. */
export async function seedGuestData(page: Page) {
  // A fixed clock keeps the appointment upcoming and the screens the same on every run.
  const now = new Date('2025-01-15T10:00:00');
  await page.clock.setFixedTime(now);
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const stamp = { createdAt: now.toISOString(), updatedAt: now.toISOString() };
  const data = {
    healthsync_health_records: [
      { id: 'r1', type: 'heart_rate', value: 72, unit: 'bpm', recordedAt: now.toISOString(), ...stamp },
      { id: 'r2', type: 'blood_pressure', value: 118, secondaryValue: 76, unit: 'mmHg', recordedAt: now.toISOString(), ...stamp },
    ],
    healthsync_appointments: [
      { id: 'a1', doctorName: 'Dr. Example', type: 'general', date: today, time: '15:00', status: 'scheduled', recurrence: 'monthly', ...stamp },
    ],
    healthsync_medications: [
      { id: 'm1', name: 'Vitamin D', time: '08:00', dosage: '1 tablet', takenToday: true, ...stamp },
      { id: 'm2', name: 'Magnesium', time: '21:00', takenToday: false, ...stamp },
    ],
    healthsync_doctor_contacts: [
      { id: 'd1', name: 'Dr. Example', specialty: 'General practice', phone: '000 000 000', email: 'doctor@example.com', ...stamp },
    ],
    healthsync_symptoms: [
      { id: 's1', name: 'Headache', severity: 'mild', notes: 'After lunch', recordedAt: now.toISOString(), ...stamp },
    ],
  };
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
  }, data);
}

/** For Meds, with every kind of day in the week chart and a pill count that is running out. */
export async function seedMeds(page: Page) {
  await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
  const day = (date: number, hour = 8) => new Date(2025, 0, date, hour).toISOString();
  const taken = (...dates: number[]) => dates.map((date) => ({ day: `2025-01-${String(date).padStart(2, '0')}`, pill: true }));
  const medications = [
    { id: 'm1', name: 'Vitamin D', dosage: '1000 IU', time: '08:00', takenToday: true, takenDays: taken(9, 10, 11, 13, 14, 15), pillCount: 42, createdAt: day(1), updatedAt: day(15) },
    { id: 'm2', name: 'Magnesium', dosage: '200 mg', time: '21:00', takenToday: false, takenDays: taken(12, 14), pillCount: 10, createdAt: day(11), updatedAt: day(14, 21) },
  ];
  await page.addInitScript((rows) => localStorage.setItem('healthsync_medications', rows), JSON.stringify(medications));
}
