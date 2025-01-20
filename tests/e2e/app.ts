import type { Page } from '@playwright/test';

export const SCREENS = [
  'Dashboard',
  'Health Metrics',
  'Appointments',
  'Medication',
  'Symptoms',
  'Doctors',
  'Insights',
] as const;

export async function continueAsGuest(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue without account (local only)' }).click();
}

export async function openScreen(page: Page, screen: (typeof SCREENS)[number]) {
  // Sidebar names start with an icon; only one of the two navigations is visible.
  await page.getByRole('button', { name: new RegExp(`^(\\S+ )?${screen}$`) }).click();
}
