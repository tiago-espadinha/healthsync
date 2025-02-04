import { positiveNumber } from './reading-form';

describe('positiveNumber', () => {
  // Browsers empty most of these before the form sees them, so the rule is checked directly.
  it.each(['', ' ', '0', '-1', '1e999', 'NaN'])('rejects %j', (text) => expect(positiveNumber(text)).toBeNull());
  it('accepts a decimal', () => expect(positiveNumber('65.5')).toBe(65.5));
});
