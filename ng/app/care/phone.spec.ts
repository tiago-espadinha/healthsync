import { describe, expect, it } from 'vitest';
import { telHref } from './phone';

describe('telHref', () => {
  it.each([
    ['+351 210 000 000 ext. 12', 'tel:+351210000000'],
    ['210 000 000 x12', 'tel:210000000'],
    ['210000000,12', 'tel:210000000'],
    ['210 ext. 1234', 'tel:210'],
    ['0044 (0)20 7946 0000', 'tel:00442079460000'],
    ['24x7: 800 123 456', 'tel:800123456'],
    ['(555) 010-0100', 'tel:5550100100'],
    ['+44 (0)20 7946 0000', 'tel:+442079460000'],
    ['Tel: 912 000 000', 'tel:912000000'],
    ['24h line 800 123 456', 'tel:800123456'],
    ['112', 'tel:112'],
  ])('links "%s" to %s', (typed, href) => {
    expect(telHref(typed)).toBe(href);
  });

  it.each(['', 'ask reception', '+', '( )'])('has no link for "%s"', (typed) => {
    expect(telHref(typed)).toBeNull();
  });
});
