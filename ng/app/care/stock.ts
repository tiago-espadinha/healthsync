import { computed, inject } from '@angular/core';
import type { Medications } from '../data/collections';
import { Clock } from '../data/clock';
import { dateOf } from '../data/days';
import { stockOf } from '../data/doses';
import { dayText } from '../readings/format';

/** The counted medications in the order they run out, ready to show. Has to be called in an injection context. */
export function careStock(medications: Medications) {
  const clock = inject(Clock);
  return computed(() => {
    const thisYear = clock.now().getFullYear();
    return stockOf(medications.items(), clock.now()).map((item) => ({
      ...item,
      until: item.lastDay === undefined ? 'None left' : `Lasts until ${dayText(dateOf(item.lastDay), thisYear)}`,
    }));
  });
}
