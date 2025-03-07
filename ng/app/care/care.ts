import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Doctors } from './doctors';
import { EmergencyCardBlock } from './emergency-card';

@Component({
  selector: 'hs-care',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Doctors, EmergencyCardBlock],
  template: `
    <hs-emergency-card />
    <hs-doctors />
  `,
  styles: `
    /* The blocks and their forms are items of this row; each part is only a wrapper. */
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--gap-block);
    }
  `,
})
export class Care {}
