import { METRIC_CONFIG, type HealthRecord, type MetricType } from '../../../src/types';

export const METRICS = Object.keys(METRIC_CONFIG) as MetricType[];

export const metricLabel = (type: MetricType) => METRIC_CONFIG[type].label;

export const numberText = (value: number) => value.toLocaleString('en-US');

export function readingText(record: HealthRecord): string {
  const value = numberText(record.value);
  return record.secondaryValue ? `${value}/${numberText(record.secondaryValue)} ${record.unit}` : `${value} ${record.unit}`;
}

export function readingTime(record: HealthRecord): string {
  return new Date(record.recordedAt).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
