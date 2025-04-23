/** Whether there is anything to dial. */
export const hasDigits = (phone: string): boolean => /\d/.test(phone);

/**
 * The `tel:` link of a number as it was typed, or `null` when it has no digits. Words,
 * commas and the like end the number, so that an extension is not dialled as part of it.
 */
export function telHref(phone: string): string | null {
  // The trunk zero of "+44 (0)20" is left out when the country code is dialled.
  const runs = phone.replace(/(\+\d+\s*)\(0\)/, '$1').match(/\+?[\d\s().\-\u2010-\u2015]+/g) ?? [];
  const numbers = runs.map((run) => run.replace(/[^\d+]/g, ''));
  // The longest one, so that neither "24h" nor the extension is taken for the number.
  const number = numbers.reduce((best, next) => (next.length > best.length ? next : best), '');
  return hasDigits(number) ? `tel:${number}` : null;
}
