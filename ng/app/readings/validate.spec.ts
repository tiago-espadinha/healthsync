import type { MetricType } from '../../../src/types';
import { checkReading, checkTime } from './validate';

const check = (type: MetricType, first: string, second = '') => checkReading(type, { first, second });

describe('checkReading', () => {
  it.each<[MetricType, string, string]>([
    ['weight', '20', '300'],
    ['heart_rate', '25', '250'],
    ['steps', '1', '100000'],
  ])('takes both ends of the %s range and nothing outside it', (type, low, high) => {
    expect(check(type, low)).toEqual({ value: Number(low) });
    expect(check(type, high)).toEqual({ value: Number(high) });
    expect(check(type, String(Number(low) - 1)).errors?.first).toContain('between');
    expect(check(type, String(Number(high) + 1)).errors?.first).toContain('between');
  });

  it.each(['', ' ', '-72', '7e1', 'NaN', '72kg', '1.2.3', '1,2,3', '.'])('rejects the weight %j', (text) => {
    expect(check('weight', text).errors?.first).toBe('Enter a value between 20 and 300 kg.');
  });

  it('reads a decimal comma and spaces around the number', () => {
    expect(check('weight', ' 72,4 ')).toEqual({ value: 72.4 });
    expect(check('weight', '19.99').errors).toBeDefined();
    expect(check('weight', '300.01').errors).toBeDefined();
  });

  it('counts whole steps and never reads "10,000" as ten', () => {
    expect(check('steps', '10,000')).toEqual({ value: 10_000 });
    expect(check('steps', '100.5').errors).toBeDefined();
    expect(check('steps', '10,5').errors).toBeDefined();
    expect(check('steps', '100,001').errors).toBeDefined();
  });

  it.each([
    ['60', '30'],
    ['260', '160'],
  ])('takes the blood pressure %s/%s', (first, second) => {
    expect(check('blood_pressure', first, second)).toEqual({ value: Number(first), secondaryValue: Number(second) });
  });

  it('names the blood pressure value that is wrong', () => {
    expect(check('blood_pressure', '59', '40').errors).toEqual({ first: expect.stringContaining('systolic') });
    expect(check('blood_pressure', '261', '80').errors).toEqual({ first: expect.stringContaining('systolic') });
    expect(check('blood_pressure', '120', '29').errors).toEqual({ second: expect.stringContaining('diastolic') });
    expect(check('blood_pressure', '220', '161').errors).toEqual({ second: expect.stringContaining('diastolic') });
    expect(check('blood_pressure', '80', '80').errors).toEqual({ second: expect.stringContaining('below') });
    expect(Object.keys(check('blood_pressure', '', '').errors!)).toEqual(['first', 'second']);
  });

  it('stores sleep as hours', () => {
    expect(check('sleep', '7', '30')).toEqual({ value: 7.5 });
    expect(check('sleep', '8')).toEqual({ value: 8 });
    expect(check('sleep', '', '20')).toEqual({ value: 20 / 60 });
    expect(check('sleep', '24', '0')).toEqual({ value: 24 });
  });

  it.each([['', ''], ['0', '0'], ['24', '1'], ['25', ''], ['7.5', ''], ['7', '60'], ['7', 'x']])(
    'rejects %j hours and %j minutes of sleep',
    (hours, minutes) => expect(check('sleep', hours, minutes).errors).toBeDefined(),
  );
});

describe('checkTime', () => {
  const now = new Date(2026, 2, 1, 10, 30, 20);

  it('reads the date and time as local', () => {
    expect(checkTime({ date: '2026-02-28', time: '23:59' }, now)).toEqual({
      recordedAt: new Date(2026, 1, 28, 23, 59).toISOString(),
    });
  });

  it('takes the current minute and nothing later', () => {
    expect(checkTime({ date: '2026-03-01', time: '10:30' }, now).errors).toBeUndefined();
    expect(checkTime({ date: '2026-03-01', time: '10:31' }, now).errors).toEqual({ time: expect.any(String) });
    expect(checkTime({ date: '2026-03-02', time: '00:00' }, now).errors).toEqual({ date: expect.any(String) });
  });

  it('does not take a year of two digits for one of the last century', () => {
    expect(checkTime({ date: '0026-02-28', time: '10:00' }, now).errors).toEqual({ date: expect.stringContaining('year') });
  });

  it('asks for the half that is missing', () => {
    expect(Object.keys(checkTime({ date: '', time: '10:00' }, now).errors!)).toEqual(['date']);
    expect(Object.keys(checkTime({ date: '', time: '' }, now).errors!)).toEqual(['date', 'time']);
  });
});
