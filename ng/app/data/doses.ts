import type { Medication } from '../../../src/types';
import { dateOf } from './days';

/**
 * Whether the dose was marked taken on `day` or later. `takenToday` alone is not enough:
 * nothing clears it at midnight, so it only counts for the day it was set.
 */
export function takenSince(medication: Medication, day: string): boolean {
  return medication.takenToday && Date.parse(medication.updatedAt) >= dateOf(day).getTime();
}
