import { HealthRecord, MetricType, METRIC_CONFIG } from '../types';

export interface MetricInsight {
  type: MetricType;
  label: string;
  icon: string;
  unit: string;
  current: number;
  average: number;
  min: number;
  max: number;
  weeklyChange: number | null;
  trend: 'up' | 'down' | 'stable';
  recordCount: number;
}

function getRecordsForType(records: HealthRecord[], type: MetricType): HealthRecord[] {
  return records
    .filter(r => r.type === type)
    .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
}

function getRecordsInRange(records: HealthRecord[], days: number): HealthRecord[] {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  return records.filter(r => new Date(r.recordedAt) >= cutoff);
}

export function calculateInsight(records: HealthRecord[], type: MetricType): MetricInsight | null {
  const typeRecords = getRecordsForType(records, type);
  if (typeRecords.length === 0) return null;

  const config = METRIC_CONFIG[type];
  const values = typeRecords.map(r => r.value);
  const current = values[0];
  const average = values.reduce((a, b) => a + b, 0) / values.length;
  const min = Math.min(...values);
  const max = Math.max(...values);

  // Weekly change: compare this week's avg with last week's avg
  const thisWeek = getRecordsInRange(typeRecords, 7);
  const lastWeek = typeRecords.filter(r => {
    const d = new Date(r.recordedAt);
    const now = new Date();
    const daysAgo = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
    return daysAgo >= 7 && daysAgo < 14;
  });

  let weeklyChange: number | null = null;
  let trend: 'up' | 'down' | 'stable' = 'stable';

  if (thisWeek.length > 0 && lastWeek.length > 0) {
    const thisAvg = thisWeek.reduce((a, r) => a + r.value, 0) / thisWeek.length;
    const lastAvg = lastWeek.reduce((a, r) => a + r.value, 0) / lastWeek.length;
    weeklyChange = lastAvg !== 0 ? ((thisAvg - lastAvg) / lastAvg) * 100 : null;
    if (weeklyChange !== null) {
      trend = Math.abs(weeklyChange) < 1 ? 'stable' : weeklyChange > 0 ? 'up' : 'down';
    }
  }

  return {
    type,
    label: config.label,
    icon: config.icon,
    unit: config.unit,
    current,
    average: Math.round(average * 10) / 10,
    min,
    max,
    weeklyChange: weeklyChange !== null ? Math.round(weeklyChange * 10) / 10 : null,
    trend,
    recordCount: typeRecords.length,
  };
}

export function calculateAllInsights(records: HealthRecord[]): MetricInsight[] {
  const types: MetricType[] = ['weight', 'blood_pressure', 'sleep', 'heart_rate', 'steps'];
  return types
    .map(type => calculateInsight(records, type))
    .filter((insight): insight is MetricInsight => insight !== null);
}

export interface DailyAverage {
  date: string;
  value: number;
}

export function getDailyAverages(records: HealthRecord[], type: MetricType, days: number): DailyAverage[] {
  const typeRecords = getRecordsForType(records, type);
  const result: DailyAverage[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split('T')[0];

    const dayRecords = typeRecords.filter(r => r.recordedAt.startsWith(dateStr));
    if (dayRecords.length > 0) {
      const avg = dayRecords.reduce((a, r) => a + r.value, 0) / dayRecords.length;
      result.push({ date: dateStr, value: Math.round(avg * 10) / 10 });
    }
  }

  return result;
}
