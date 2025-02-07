import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'hs-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <p>This screen is not ready yet.</p>
    <p><a routerLink="/track">Log a reading</a></p>
  `,
})
export class Home {}
