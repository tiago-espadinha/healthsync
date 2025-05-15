import type { Appointment } from '../../../src/types';
import { capitalized } from '../readings/format';

/** What an appointment is called on screen: its title, or its type when it has none. */
export const appointmentName = ({ title, type }: Pick<Appointment, 'title' | 'type'>) => title || capitalized(type);
