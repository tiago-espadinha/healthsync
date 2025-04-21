import { Injector, afterNextRender, inject } from '@angular/core';

/**
 * Returns a function that focuses an element once it is rendered, for when the pressed button
 * may be gone, which would send keyboard users back to the top. It does nothing when the
 * visitor has gone on to type somewhere. Has to be called in an injection context.
 */
export function laterFocus(): (...ids: string[]) => void {
  const injector = inject(Injector);
  return (...ids) =>
    afterNextRender(
      {
        write: () => {
          if (document.activeElement?.matches('input, select, textarea')) return;
          ids.map((id) => document.getElementById(id)).find(Boolean)?.focus();
        },
      },
      { injector },
    );
}
