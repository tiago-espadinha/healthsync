import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Checkups } from './checkups';
import { Doctors } from './doctors';
import { EmergencyCardBlock } from './emergency-card';
import { OtherStock } from './other-stock';
import { Refill } from './refill';

@Component({
  selector: 'hs-care',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Checkups, Doctors, EmergencyCardBlock, OtherStock, Refill],
  template: `
    <hs-refill />
    <hs-checkups />
    <hs-emergency-card />
    <hs-other-stock />
    <hs-doctors />
  `,
  styles: `
    /* Each part is a column of its block and that block's form. */
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--gap-block);
    }
  `,
})
export class Care {}
