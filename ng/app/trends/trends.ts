import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { RoutineMetric } from '../../../src/types';
import { AccountData } from '../data/account-data';
import { Clock } from '../data/clock';
import { addDays } from '../data/days';
import { Topic } from '../home/topic';
import { Unread } from '../shell/unread';
import { chartOf } from './chart';
import { LinesUp } from './lines-up';
import { TargetList } from './targets';
import { TrendChart } from './trend-chart';
import { CHART_DAYS, dailyValues, linesUp, plainWords, pressureWeek, targetText, topSymptom } from './trend';

const METRICS: readonly { readonly id: RoutineMetric; readonly label: string; readonly title: string; readonly none: string }[] = [
  { id: 'blood_pressure', label: 'Pressure', title: 'Systolic', none: 'blood pressure' },
  { id: 'weight', label: 'Weight', title: 'Weight, kg', none: 'weight' },
  { id: 'sleep', label: 'Sleep', title: 'Sleep, hours', none: 'sleep' },
  { id: 'heart_rate', label: 'Heart rate', title: 'Heart rate, bpm', none: 'heart rate' },
];

/** Belongs to one session: `App` creates a new one when the session changes. */
@Component({
  selector: 'hs-trends',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LinesUp, TargetList, Topic, TrendChart, Unread],
  templateUrl: './trends.html',
  styleUrl: './trends.css',
})
export class Trends {
  protected readonly session = inject(AccountData).session();
  protected readonly records = this.session.healthRecords;
  protected readonly medications = this.session.medications;
  protected readonly clock = inject(Clock);
  protected readonly metrics = METRICS;

  protected readonly metric = signal<RoutineMetric>('blood_pressure');
  protected readonly shown = computed(() => METRICS.find(({ id }) => id === this.metric())!);

  private readonly targetOf = (metric: RoutineMetric) => this.session.targets.items().find(({ id }) => id === metric);

  protected readonly pressure = computed(() => {
    const target = this.targetOf('blood_pressure');
    return {
      week: pressureWeek(this.records.items(), target, this.clock.today()),
      target: this.session.targets.error()
        ? 'Your target could not be read'
        : this.session.targets.loading()
          ? 'Loading your target…'
          : target
            ? `Your target is ${targetText(target)}`
            : 'No target set',
    };
  });

  /** The day of the latest medication change noted after a visit, within the chart's days. */
  private readonly change = computed(() => {
    const today = this.clock.today();
    const from = addDays(today, 1 - CHART_DAYS);
    return this.session.visits
      .items()
      .filter(({ day, medicationChanges }) => medicationChanges && day >= from && day <= today)
      .map(({ day }) => day)
      .sort()
      .at(-1);
  });

  protected readonly chart = computed(() => {
    const metric = this.metric();
    const today = this.clock.today();
    const days = dailyValues(this.records.items(), metric, addDays(today, 1 - CHART_DAYS), today);
    if (days.length === 0) return undefined;
    const marks = { change: this.change(), symptom: topSymptom(this.session.symptoms.items(), today) };
    return chartOf(metric, days, this.targetOf(metric), marks, today);
  });

  /** Entries that add marks to the chart, when they could not be read. */
  protected readonly missing = computed(() =>
    [
      { label: 'Symptoms', source: this.session.symptoms },
      { label: 'Medication changes', source: this.session.visits },
    ].filter(({ source }) => source.error()),
  );

  protected readonly finding = computed(() =>
    linesUp(this.session.symptoms.items(), this.records.items(), this.change(), this.clock.today()),
  );
  protected readonly findingUnknown = computed(() => {
    if (this.missing().length > 0) {
      const names = this.missing().map(({ label }) => label.toLowerCase());
      return `Your ${names.join(' and ')} could not be shown, so nothing can be compared.`;
    }
    const loading = this.session.symptoms.loading() || this.session.visits.loading();
    return loading ? 'Loading your entries…' : undefined;
  });

  protected readonly dosesUnread = computed(() => this.medications.loading() || this.medications.error() !== null);
  protected readonly words = computed(() =>
    plainWords(
      this.records.items(),
      this.session.targets.items(),
      // One added after a failed load is there without the others.
      this.dosesUnread() ? [] : this.medications.items(),
      this.clock.now(),
    ),
  );
}
