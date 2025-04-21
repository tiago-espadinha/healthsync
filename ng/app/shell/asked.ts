import type { Router } from '@angular/router';

/**
 * The checkup whose "Book" led to the screen being opened. Going back or forward brings the
 * address back with what was asked then, which does not ask again.
 */
export function askedCheckup(router: Router): unknown {
  const navigation = router.currentNavigation();
  return navigation?.trigger === 'imperative' ? navigation.extras.state?.['checkup'] : undefined;
}
