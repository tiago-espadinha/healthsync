import { ChangeDetectionStrategy, Component, Injector, afterNextRender, computed, inject, linkedSignal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccountData } from '../data/account-data';
import { appointmentName } from '../data/appointment-name';
import { Clock } from '../data/clock';
import { dateOf, daysBetween } from '../data/days';
import { Topic } from '../home/topic';
import { fullDay } from '../plan/month';
import { capitalized, dateText } from '../readings/format';
import { AfterVisit } from './after-visit';
import { DownloadSummary } from './download-summary';
import { PeriodStats } from './period-stats';
import { Questions } from './questions';
import { findVisit, periodOf, symptomCounts, visitToOpen, within, type Visit } from './visit';

/** Belongs to one session: `App` creates a new one when the session changes. */
@Component({
  selector: 'hs-visits',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AfterVisit, DownloadSummary, PeriodStats, Questions, RouterLink, Topic],
  template: `
    <!-- Tracked, so that nothing typed for one visit is left in the next. -->
    @for (visit of shown(); track visit.appointment.id + visit.day) {
      <div class="row">
        <section class="block block-blue summary" aria-labelledby="visit">
          <h2 id="visit" class="block-label" tabindex="-1">{{ about().title }}</h2>
          <p class="countdown">
            @if (about().days === 0) {
              <span class="stat">Today</span>
            } @else {
              <span class="stat stat-l" [class.long]="about().days > 999">{{ about().days }}</span
              >&ngsp;
              <span class="days"
                >{{ about().days === 1 ? 'day' : 'days' }} <br class="on-phone" />{{ about().past ? 'ago' : 'to go' }}</span
              >
            }
          </p>
          <div class="when">
            <p class="time">{{ about().when }}</p>
            @if (about().cancelled) {
              <p>This visit was cancelled.</p>
            }
            <hs-download-summary [visit]="visit" [period]="period()!" [session]="session" />
          </div>
        </section>

        <hs-period-stats class="wide" [visit]="visit" [period]="period()!" [session]="session" />
      </div>

      <div class="row">
        <hs-topic class="block block-inverse" label="Questions to ask" [source]="session.visits">
          <hs-questions [visit]="visit" [session]="session" />
        </hs-topic>

        <div class="block block-subtle">
          <hs-topic label="Symptoms you logged" [source]="session.symptoms">
            @if (symptoms().length > 0) {
              <ul class="rows">
                @for (symptom of symptoms(); track symptom.name) {
                  <li>
                    <div class="row-main">
                      <p class="name">{{ symptom.name }}</p>
                      <p class="meta">{{ symptom.about }}</p>
                    </div>
                    <span class="times">{{ symptom.count }}×</span>
                  </li>
                }
              </ul>
            } @else {
              <p>None logged in this period.</p>
            }
          </hs-topic>
          <hs-topic label="Medication now" [source]="medications">
            @if (medicationNow().length > 0) {
              <ul class="rows">
                @for (medication of medicationNow(); track medication.id) {
                  <li>
                    <div class="row-main">
                      <p class="name">{{ medication.text }}</p>
                      <p class="meta">{{ medication.started }}</p>
                    </div>
                  </li>
                }
              </ul>
            } @else {
              <p>No medication added yet.</p>
            }
          </hs-topic>
        </div>

        <hs-topic class="block" label="After the visit" [source]="session.visits">
          <hs-after-visit [visit]="visit" [session]="session" />
        </hs-topic>
      </div>
    } @empty {
      <hs-topic class="block" label="Your visit" [source]="source" [bars]="[]">
        @if (address().id === null) {
          <p>No visit coming up. Book an appointment in Plan to prepare for it here.</p>
          <p>Earlier visits open from their day in Plan.</p>
        } @else {
          <p>There is no visit at this address. The appointment may have been moved to another day or deleted.</p>
        }
        <a class="pill" routerLink="/plan">Open Plan</a>
      </hs-topic>
    }
  `,
  styles: `
    :host {
      --topic-label: 17px;

      display: flex;
      flex-direction: column;
      gap: var(--gap-block);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--gap-block);
    }
    .row > * {
      flex: 1 1 300px;
      min-width: 0;
    }
    .row > .wide {
      flex: 2 1 420px;
    }
    .summary {
      justify-content: space-between;
      min-height: 380px;
      overflow-wrap: anywhere;
    }
    .countdown > * {
      display: block;
    }
    .stat-l {
      font-size: 150px;
      line-height: 0.85;
    }
    .stat-l.long {
      font-size: var(--text-display-m);
    }
    .days {
      margin-top: 4px;
      font-weight: 800;
      font-size: 28px;
      line-height: 1;
      letter-spacing: -0.02em;
    }
    .on-phone {
      display: none;
    }
    .when {
      width: 100%;
      padding-top: 16px;
      border-top: var(--border) solid var(--text);
    }
    .time {
      font-weight: 800;
      font-size: var(--text-label);
    }
    hs-download-summary {
      margin-top: 2px;
    }
    .block-subtle > hs-topic {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }
    .rows > li {
      flex-wrap: nowrap;
      padding: 10px 0;
      overflow-wrap: anywhere;
    }
    .rows > li:last-child {
      border-bottom: 0;
    }
    .name {
      font-weight: 600;
    }
    .times {
      flex: none;
      font-weight: 800;
      font-size: 24px;
      letter-spacing: -0.02em;
    }
    @media (max-width: 767.98px) {
      .row > *,
      .row > .wide {
        flex-basis: 100%;
      }
      .summary {
        gap: 14px;
        min-height: 0;
      }
      .summary .block-label {
        font-size: 17px;
      }
      .countdown {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: 8px 12px;
      }
      .stat-l {
        font-size: 120px;
      }
      .stat-l.long {
        font-size: 84px;
      }
      .days {
        margin: 0;
        font-size: 22px;
        line-height: 1.05;
      }
      .on-phone {
        display: inline;
      }
      .when {
        padding-top: 14px;
      }
      .time {
        font-size: 17px;
      }
      .times {
        font-size: 22px;
      }
    }
  `,
})
export class Visits {
  protected readonly session = inject(AccountData).session();
  protected readonly medications = this.session.medications;
  private readonly appointments = this.session.appointments;
  private readonly clock = inject(Clock);
  private readonly injector = inject(Injector);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });

  /** Empty on `/visits`, which picks the visit itself. */
  protected readonly address = computed(() => ({ id: this.params().get('id'), day: this.params().get('day') ?? '' }));

  /** Kept for as long as it exists: following the clock would swap the page while someone types. */
  private readonly picked = linkedSignal<ReturnType<typeof this.appointments.items>, Visit | undefined>({
    source: this.appointments.items,
    computation: (items, previous) => {
      const before = previous?.value;
      const kept = before && findVisit(items, before.appointment.id, before.day);
      return kept ?? visitToOpen(items, untracked(this.clock.now));
    },
  });
  private readonly visit = computed(() => {
    const { id, day } = this.address();
    return id === null ? this.picked() : findVisit(this.appointments.items(), id, day);
  });
  protected readonly shown = computed(() => {
    const visit = this.visit();
    return visit ? [visit] : [];
  });

  /** The appointments, for the block that is gone once a retry has found the visit. */
  protected readonly source = {
    error: this.appointments.error,
    loading: this.appointments.loading,
    onServer: this.appointments.onServer,
    load: async () => {
      await this.appointments.load();
      if (this.visit()) afterNextRender({ write: () => document.getElementById('visit')?.focus() }, { injector: this.injector });
    },
  };

  private readonly thisYear = computed(() => dateOf(this.clock.today()).getFullYear());

  protected readonly about = computed(() => {
    const visit = this.visit()!;
    const { appointment, day } = visit;
    const days = daysBetween(this.clock.today(), day);
    return {
      title: `${appointmentName(appointment)}, ${appointment.doctorName}`,
      days: Math.abs(days),
      past: days < 0,
      when: `${fullDay(day)}, ${appointment.time.slice(0, 5)}`,
      cancelled: appointment.status === 'cancelled',
    };
  });

  protected readonly period = computed(() => {
    const visit = this.visit();
    return visit && periodOf(this.appointments.items(), visit, this.clock.now());
  });

  protected readonly symptoms = computed(() =>
    symptomCounts(within(this.session.symptoms.items(), this.period()!)).map(({ name, count, worst, lastAt }) => {
      const last = dateText(new Date(lastAt), this.thisYear());
      const severity = count > 1 && worst !== 'mild' ? `Up to ${worst}` : capitalized(worst);
      return { name, count, about: `${severity}, ${count > 1 ? 'last on ' : ''}${last}` };
    }),
  );

  protected readonly medicationNow = computed(() =>
    [...this.medications.items()]
      .sort((a, b) => a.time.localeCompare(b.time))
      .map(({ id, name, dosage, time, createdAt }) => ({
        id,
        text: `${[name, dosage].filter(Boolean).join(', ')}, daily at ${time.slice(0, 5)}`,
        started: `Started ${dateText(new Date(createdAt), this.thisYear())}`,
      })),
  );
}
