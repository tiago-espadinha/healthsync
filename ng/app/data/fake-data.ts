import { vi } from 'vitest';

const none = () => vi.fn(async (): Promise<unknown[]> => []);

/** The answers for an account without any rows. */
export const emptyAccount = () => ({
  fetchHealthRecords: none(),
  fetchAppointments: none(),
  fetchMedications: none(),
  fetchSymptoms: none(),
  fetchContacts: none(),
  fetchVisits: none(),
  fetchRoutines: none(),
  fetchTargets: none(),
  fetchEmergencyCard: none(),
  fetchCheckups: none(),
});
