import { DestroyRef, ElementRef, Injector, afterNextRender, inject, signal } from '@angular/core';
import { DeletedElsewhereError } from '../data/collection';

/** The saving of one form. Has to be called in an injection context. */
export function formSaving() {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);
  const destroyRef = inject(DestroyRef);
  const saving = signal(false);
  const failed = signal<string | null>(null);
  const focus = (selector: string) =>
    afterNextRender({ write: () => host.querySelector<HTMLElement>(selector)?.focus() }, { injector });

  return {
    saving: saving.asReadonly(),
    failed: failed.asReadonly(),
    focusInvalid: () => focus('[aria-invalid]'),
    /** Calls `saved` unless the save failed, or another screen or account has taken over. */
    async save(change: () => Promise<void>, saved: () => void): Promise<void> {
      if (saving()) return;
      failed.set(null);
      saving.set(true);
      let error: unknown;
      try {
        await change();
      } catch (thrown) {
        console.error(thrown);
        error = thrown;
      }
      if (destroyRef.destroyed) return;
      saving.set(false);
      if (!error) {
        saved();
        return;
      }
      failed.set(
        error instanceof DeletedElsewhereError
          ? 'Not saved: this was deleted in another tab. Your values are kept until you close the form.'
          : 'Could not save. Your values are kept. Try again.',
      );
      // The disabled fieldset may have dropped the focus, which would send keyboard users back to the top.
      if (document.activeElement === document.body) focus('[type="submit"]');
    },
  };
}
