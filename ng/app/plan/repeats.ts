import type { RecurrencePattern } from '../../../src/types';

export const REPEATS: Record<RecurrencePattern, string> = {
  none: 'Does not repeat',
  weekly: 'Every week',
  biweekly: 'Every 2 weeks',
  monthly: 'Every month',
  yearly: 'Every year',
};
