import type { Route, Routes } from '@angular/router';

/** What `App` needs to know about the screen a URL leads to. */
export interface ScreenData {
  readonly heading: string;
  /** Shows the heading as a large title. Other screens keep it for screen readers only. */
  readonly titled?: boolean;
  /** Shown without an account or guest mode, because it holds no personal data. */
  readonly open?: boolean;
}

function screen(path: string, data: ScreenData, loadComponent: Route['loadComponent']): Route {
  return { path, title: `${data.heading} · HealthSync`, data, loadComponent };
}

const placeholder = () => import('./screens/placeholder').then((m) => m.Placeholder);
const visits = () => import('./visits/visits').then((m) => m.Visits);

/** One level deep: `App` reads the screen from the first child of the root route. */
export const routes: Routes = [
  screen('', { heading: 'Home' }, () => import('./home/home').then((m) => m.Home)),
  screen('track', { heading: 'Track', titled: true }, () => import('./readings/readings').then((m) => m.Readings)),
  screen('plan', { heading: 'Plan' }, () => import('./plan/plan').then((m) => m.Plan)),
  screen('meds', { heading: 'Meds' }, () => import('./meds/meds').then((m) => m.Meds)),
  screen('visits', { heading: 'Visits' }, visits),
  screen('visits/:id/:day', { heading: 'Visits' }, visits),
  screen('routines', { heading: 'Routines' }, () => import('./routines/routines').then((m) => m.Routines)),
  screen('trends', { heading: 'Trends' }, () => import('./trends/trends').then((m) => m.Trends)),
  screen('care', { heading: 'Care' }, () => import('./care/care').then((m) => m.Care)),
  screen('account', { heading: 'Account' }, placeholder),
  screen('sign-in', { heading: 'Sign in', open: true }, () => import('./sign-in/sign-in').then((m) => m.SignIn)),
  screen('**', { heading: 'Page not found', open: true }, () => import('./screens/not-found').then((m) => m.NotFound)),
];
