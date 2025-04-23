import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountData } from '../data/account-data';
import { Clock } from '../data/clock';
import { dateOf } from '../data/days';
import { routinesOn } from '../data/routines';
import { LABELS, dayText, hoursAndMinutes, numberText, sleepText, timeText } from '../readings/format';
import { DeviceImport } from './device-import';
import { Doses } from './doses';
import { BANDS, latest, pressureBand, sleepWeek, upcoming, weightTrend } from './summary';
import { Topic } from './topic';

const CHART = { width: 600, height: 90 };
const COMING_UP = 3;

/** Belongs to one session: `App` creates a new one when the session changes. */
@Component({
  selector: 'hs-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DeviceImport, Doses, RouterLink, Topic],
  template: `
    @if (session.deviceImport; as source) {
      <hs-device-import [source]="source" />
    }
    <div class="row">
      <hs-topic class="block block-blue tall weight" label="Weight" [source]="records" [bars]="[80, 70]">
        @if (trend(); as trend) {
          <span aside class="trend">{{ trend.text }}</span>
        }
        @if (weight(); as weight) {
          <div>
            <p class="stat stat-l">{{ weight.value }} <small>kg</small></p>
            <p class="when">{{ weight.when }}</p>
          </div>
          @if (trend(); as trend) {
            <svg
              role="img"
              [attr.aria-label]="trend.summary"
              [attr.viewBox]="'0 0 ' + chart.width + ' ' + chart.height"
              preserveAspectRatio="none"
            >
              <polyline [attr.points]="line()" vector-effect="non-scaling-stroke" />
            </svg>
          }
        } @else {
          <div class="empty">
            <p>No weight logged yet.</p>
            <a class="pill" routerLink="/track" fragment="log" [state]="{ metric: 'weight' }">Log weight</a>
          </div>
        }
      </hs-topic>

      <hs-topic class="block block-yellow tall" label="Next appointment" [source]="appointments" [bars]="[70, 80]">
        @if (visits()[0]; as next) {
          <p class="countdown">
            @if (next.daysLeft === 0) {
              <span class="stat">Today</span>
            } @else {
              <span class="stat stat-m">{{ next.daysLeft }}</span>&ngsp;
              <span class="days">{{ next.daysLeft === 1 ? 'day' : 'days' }} to go</span>
            }
          </p>
          <div class="next">
            <p class="title">{{ next.title }}</p>
            <p>{{ next.doctor }}</p>
            <p>{{ next.when }}</p>
          </div>
        } @else {
          <p>Nothing booked.</p>
        }
      </hs-topic>

      <hs-topic class="block block-inverse tall" label="Sleep" [source]="records" [bars]="[70, 80]">
        @if (sleep(); as sleep) {
          <div>
            <p class="stat">
              @if (sleep.last.hours) {
                {{ sleep.last.hours }}<small>&nbsp;h </small>
              }
              {{ sleep.last.minutes }}<small>&nbsp;m</small>
            </p>
            @if (sleep.last.day) {
              <p class="when">{{ sleep.last.day }}</p>
            }
          </div>
          <div class="nights">
            <div class="bars" role="img" [attr.aria-label]="sleep.summary">
              @for (night of sleep.nights; track night.day) {
                <span [style.height.%]="night.height" [class.last]="night.last"></span>
              }
            </div>
            <p class="average">Week average {{ sleep.average }}</p>
          </div>
        } @else {
          <div class="empty">
            <p>No sleep logged in the last 7 days.</p>
            <a class="pill" routerLink="/track" fragment="log" [state]="{ metric: 'sleep' }">Log sleep</a>
          </div>
        }
      </hs-topic>
    </div>

    <div class="row">
      <hs-topic class="block" label="Blood pressure" [source]="records" [bars]="[80, 72]">
        @if (pressure(); as pressure) {
          <div>
            <p class="stat">{{ pressure.systolic }}<span class="slash">/</span>{{ pressure.diastolic }}</p>
            <p class="when">{{ pressure.when }}</p>
          </div>
          @if (pressure.band; as band) {
            <div class="scale">
              <div class="meter" role="img" [attr.aria-label]="band + ', on a scale of normal, elevated and high'">
                <span></span><span></span><span></span>
              </div>
              <p class="bands">
                @for (name of bands; track name) {
                  <span
                    >{{ name }}@if (name === band) {: you<span class="wide">&nbsp;are here</span>}</span
                  >
                }
              </p>
              <p class="meta">Ranges: ACC/AHA</p>
            </div>
          }
        } @else {
          <div class="empty">
            <p>No blood pressure logged yet.</p>
            <a class="pill" routerLink="/track" fragment="log" [state]="{ metric: 'blood_pressure' }">Log blood pressure</a>
          </div>
        }
      </hs-topic>

      <hs-doses [session]="session" />

      @if (due().length > 0 || routinesFailed()) {
        <hs-topic class="block routines" role="region" aria-label="Routines due" label="Routines due" [source]="routines">
          <ul class="rows">
            @for (item of due(); track item.id) {
              <li>
                <div class="what">
                  <p class="name">{{ item.name }}</p>
                  <p class="meta">{{ item.time }}</p>
                </div>
                <a
                  class="pill pill-strong"
                  routerLink="/track"
                  fragment="log"
                  [state]="{ metric: item.metric }"
                  [attr.aria-label]="'Log reading: ' + item.name + ', ' + item.time"
                  >Log reading</a
                >
              </li>
            } @empty {
              <li>{{ recordsKnown() ? 'Nothing due now.' : 'Your readings are needed to show what is due.' }}</li>
            }
          </ul>
          <a class="calendar" routerLink="/routines">Open routines</a>
        </hs-topic>
      }

      <hs-topic class="block block-subtle coming" label="Coming up" [source]="appointments" [bars]="[54, 54, 54, 44]">
        @if (visits().length > 0) {
          <ul class="rows">
            @for (visit of visits(); track visit.id + visit.date) {
              <li>
                <span class="number">{{ visit.dayNumber }}</span>
                <div class="what">
                  <p class="name">{{ visit.title }}, {{ visit.doctor }}</p>
                  <p class="meta">{{ visit.rest }}</p>
                </div>
              </li>
            }
          </ul>
          <a class="calendar" routerLink="/plan">Open calendar</a>
        } @else {
          <p>Nothing planned. New appointments show up here.</p>
        }
      </hs-topic>
    </div>
  `,
  styleUrl: './home.css',
})
export class Home {
  protected readonly session = inject(AccountData).session();
  protected readonly records = this.session.healthRecords;
  protected readonly appointments = this.session.appointments;
  protected readonly routines = this.session.routines;
  private readonly clock = inject(Clock);
  private readonly thisYear = computed(() => dateOf(this.clock.today()).getFullYear());

  protected readonly bands = BANDS;
  protected readonly chart = CHART;

  protected readonly weight = computed(() => {
    const record = latest(this.records.items(), 'weight');
    return record && { value: numberText(record.value), when: timeText(record.recordedAt, this.thisYear()) };
  });
  protected readonly trend = computed(() => weightTrend(this.records.items(), this.clock.today()));
  protected readonly line = computed(() =>
    this.trend()
      ?.points.map(({ x, y }) => `${x * CHART.width},${y * CHART.height}`)
      .join(' '),
  );

  protected readonly sleep = computed(() => {
    const today = this.clock.today();
    const week = sleepWeek(this.records.items(), today);
    if (!week) return null;
    const longest = Math.max(...week.nights.map((night) => night.hours));
    return {
      last: {
        ...hoursAndMinutes(week.last.hours),
        day: week.last.day === today ? undefined : dayText(dateOf(week.last.day), this.thisYear()),
      },
      nights: week.nights.map(({ day, hours }) => ({ day, height: (hours / longest) * 100, last: day === week.last.day })),
      average: sleepText(week.average),
      summary: week.summary,
    };
  });

  protected readonly pressure = computed(() => {
    const record = latest(this.records.items(), 'blood_pressure');
    if (!record) return null;
    const { value, secondaryValue } = record;
    return {
      systolic: numberText(value),
      diastolic: secondaryValue === undefined ? '?' : numberText(secondaryValue),
      band: secondaryValue === undefined ? null : pressureBand(value, secondaryValue),
      when: timeText(record.recordedAt, this.thisYear()),
    };
  });

  /** Stays true after a retry, or the block and the focus in it could be gone with the button. */
  protected readonly routinesFailed = linkedSignal<boolean, boolean>({
    source: () => this.routines.error() !== null,
    computation: (failed, previous) => failed || (previous?.value ?? false),
  });
  protected readonly recordsKnown = computed(() => !this.records.loading() && !this.records.error());
  /** Nothing while the readings load or have failed: they may already hold what looks due. */
  protected readonly due = computed(() => {
    if (!this.recordsKnown()) return [];
    return routinesOn(this.routines.items(), this.records.items(), this.clock.today())
      .filter(({ reading }) => !reading)
      .map(({ routine: { id, metric, time } }) => ({ id, metric, time, name: LABELS[metric] }));
  });

  protected readonly visits = computed(() => upcoming(this.appointments.items(), this.clock.now()).slice(0, COMING_UP));
}
