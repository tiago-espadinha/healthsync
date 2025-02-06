import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'hs-placeholder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p>This screen is not ready yet.</p>`,
})
export class Placeholder {}
