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
      { id: 'a1', doctorName: 'Dr. Example', type: 'general', date: today, time: '15:00', status: 'scheduled', recurrence: 'monthly',
        notes: 'Bring the blood pressure log and the list of medications', ...stamp },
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

/** For Visits: one to prepare for, the one before it, and what happened in between. Kept on a reload. */
export async function seedVisits(page: Page) {
  await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
  const at = (month: number, date: number, hour = 9) => new Date(2025, month - 1, date, hour).toISOString();
  const stamp = { createdAt: at(1, 2), updatedAt: at(1, 2) };
  const reading = (id: string, type: string, value: number, date: number, secondaryValue?: number) =>
    ({ id, type, value, secondaryValue, unit: '', recordedAt: at(1, date), ...stamp });
  const booking = (id: string, date: string, status = 'scheduled') =>
    ({ id, doctorName: 'Dr. Conceição', type: 'general', date, time: '14:00', status, recurrence: 'none', ...stamp });
  const data = {
    healthsync_health_records: [
      reading('r1', 'weight', 72.4, 14),
      reading('r2', 'blood_pressure', 132, 13, 84),
      reading('r3', 'blood_pressure', 118, 12, 76),
      reading('r4', 'sleep', 7.2, 12),
      reading('r5', 'weight', 74.2, 6),
    ],
    healthsync_appointments: [booking('next', '2025-01-23'), booking('before', '2025-01-03'), booking('off', '2025-01-24', 'cancelled')],
    healthsync_medications: [
      {
        id: 'm1', name: 'Magnesium', dosage: '200 mg', time: '08:00', takenToday: true, ...stamp,
        takenDays: [10, 11, 13, 14, 15].map((date) => ({ day: `2025-01-${date}`, pill: true })),
      },
    ],
    healthsync_symptoms: [
      { id: 's2', name: 'Headache', severity: 'mild', recordedAt: at(1, 11), ...stamp },
      { id: 's1', name: 'Headache', severity: 'moderate', recordedAt: at(1, 8), ...stamp },
    ],
  };
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(value));
    }
  }, data);
}

/** For Routines and Home: one done and one due today, a missed day and a weekly one. */
export async function seedRoutines(page: Page) {
  await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
  const at = (date: number, hour = 9) => new Date(2025, 0, date, hour).toISOString();
  const stamp = { createdAt: at(1), updatedAt: at(1) };
  const routine = (id: string, metric: string, time: string, repeat = 'daily', weekday?: number) =>
    ({ id, metric, time, repeat, weekday, ...stamp });
  const data = {
    healthsync_routines: [
      routine('w', 'weight', '08:00'),
      routine('b', 'blood_pressure', '20:00'),
      routine('s', 'sleep', '07:30', 'weekly', 4),
    ],
    // Newest first, as the app stores them.
    healthsync_health_records: [15, 13].map((date) =>
      ({ id: `r${date}`, type: 'weight', value: 72.4, unit: 'kg', recordedAt: at(date), ...stamp })),
  };
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
  }, data);
}

/** For Trends: a month of readings, a repeated symptom, a medication change, targets and a visit to take them to. */
export async function seedTrends(page: Page) {
  await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
  const at = (month: number, date: number) => new Date(2025, month, date, 9).toISOString();
  const stamp = { createdAt: at(0, 1), updatedAt: at(0, 1) };
  // Every other day, newest first as the app stores them, falling after the change on 3 January.
  const readings = Array.from({ length: 15 }, (_, index) => 15 - index * 2).flatMap((date, index) => {
    const reading = (type: string, value: number, secondaryValue?: number) =>
      ({ id: `${type}${index}`, type, value, secondaryValue, unit: '', recordedAt: at(0, date), ...stamp });
    const before = date < 3 ? 12 : index;
    return [
      reading('blood_pressure', 118 + before, 76 + Math.round(before / 2)),
      reading('weight', 72 + (index % 3) * 0.4),
      reading('sleep', 6.75 + (index % 2)),
      reading('heart_rate', 62 + (index % 4)),
    ];
  });
  const data = {
    healthsync_health_records: readings,
    healthsync_symptoms: [13, 9, 5].map((date) =>
      ({ id: `s${date}`, name: 'Headache', severity: 'mild', recordedAt: at(0, date), ...stamp })),
    healthsync_appointments: [
      { id: 'next', doctorName: 'Dr. Example', type: 'general', date: '2025-01-23', time: '14:00', status: 'scheduled', recurrence: 'none', ...stamp },
    ],
    healthsync_visits: [
      { id: 'v', appointmentId: 'before', day: '2025-01-03', questions: [], medicationChanges: 'Dose raised to 10 mg', ...stamp },
    ],
    healthsync_targets: [
      { id: 'blood_pressure', max: 130, secondaryMax: 80, ...stamp },
      { id: 'weight', min: 70, max: 73, ...stamp },
      { id: 'sleep', min: 7.5, ...stamp },
    ],
  };
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(value));
    }
  }, data);
}
