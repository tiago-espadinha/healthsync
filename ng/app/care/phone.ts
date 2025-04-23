/** Whether there is anything to dial. */
export const hasDigits = (phone: string): boolean => /\d/.test(phone);

/**
 * The `tel:` link of a number as it was typed, or `null` when it has no digits. Words,
 * commas and the like end the number, so that an extension is not dialled as part of it.
 */
export function telHref(phone: string): string | null {
  const dialled = phone
    // The trunk zero of "+44 (0)20" is left out when the country code is dialled.
    .replace(/((?:\+|\b00)\d+\s*)\(0\)/, '$1')
    // An extension may be longer than the number. Three digits first, so that "24x7" stays.
    .replace(/((?:\d[\s().-]*){3})(?:ext|x|,|;|#).*/is, '$1');
  const runs = dialled.match(/\+?[\d\s().\-\u2010-\u2015]+/g) ?? [];
  const numbers = runs.map((run) => run.replace(/[^\d+]/g, ''));
  // The longest one, so that the "24" of "24h" is not taken for the number.
  const number = numbers.reduce((best, next) => (next.length > best.length ? next : best), '');
  return hasDigits(number) ? `tel:${number}` : null;
}
