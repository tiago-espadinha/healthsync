import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'hs-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <p>There is no page at this address.</p>
    <p><a routerLink="/">Go to Home</a></p>
  `,
})
export class NotFound {}
