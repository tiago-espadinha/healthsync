import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Control, Field } from './field';

@Component({
  selector: 'hs-field-host',
  imports: [Control, Field],
  template: `
    <hs-field label="Weight (kg)" [hint]="hint()" [error]="error()"><input hsControl /></hs-field>
    <hs-field label="Note"><textarea hsControl></textarea></hs-field>
  `,
})
class Host {
  readonly hint = signal('');
  readonly error = signal('');
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  const input = page.querySelector('input')!;
  const described = () =>
    (input.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent);
  return { fixture, page, input, described };
}

describe('Field', () => {
  it('labels each control on its own', async () => {
    const { page, input } = await render();
    expect(input.labels?.[0].textContent).toBe('Weight (kg)');
    expect(page.querySelector('textarea')!.labels?.[0].textContent).toBe('Note');
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });

  it('describes the control by its error and hint, and clears the error', async () => {
    const { fixture, input, described } = await render();
    fixture.componentInstance.hint.set('Between 20 and 300 kg.');
    fixture.componentInstance.error.set('Enter a weight.');
    await fixture.whenStable();
    expect(described()).toEqual(['Enter a weight.', 'Between 20 and 300 kg.']);
    expect(input.getAttribute('aria-invalid')).toBe('true');

    fixture.componentInstance.error.set('');
    await fixture.whenStable();
    expect(described()).toEqual(['Between 20 and 300 kg.']);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });
});
