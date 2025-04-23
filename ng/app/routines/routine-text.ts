import type { Routine } from '../../../src/types';
import { LABELS } from '../readings/format';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export const routineName = ({ metric }: Routine) => LABELS[metric];

/** "Every day", "Weekdays" or "Every Monday". */
export function repeatText({ repeat, weekday = 0 }: Routine): string {
  if (repeat === 'daily') return 'Every day';
  return repeat === 'weekdays' ? 'Weekdays' : `Every ${WEEKDAYS[weekday]}`;
}
