import { useState, useCallback, useEffect } from 'react';
import { type HealthRecord, type MetricType } from '../types';
import { loadFromStorage, saveToStorage } from '../services/storage';

export function useHealthRecords() {
  const [records, setRecords] = useState<HealthRecord[]>(() =>
    loadFromStorage<HealthRecord>('healthRecords')
  );

  useEffect(() => {
    saveToStorage('healthRecords', records);
  }, [records]);

  const addRecord = useCallback((type: MetricType, value: number, secondaryValue?: number) => {
    const unitMap: Record<MetricType, string> = {
      weight: 'kg',
      blood_pressure: 'mmHg',
      sleep: 'hours',
      heart_rate: 'BPM',
      steps: 'steps',
    };

    const now = new Date().toISOString();
    const record: HealthRecord = {
      id: crypto.randomUUID(),
      type,
      value,
      unit: unitMap[type],
      secondaryValue,
      recordedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    setRecords(prev => [record, ...prev]);
  }, []);

  const deleteRecord = useCallback((id: string) => {
    setRecords(prev => prev.filter(r => r.id !== id));
  }, []);

  const getLatestByType = useCallback((type: MetricType): HealthRecord | undefined => {
    return records.find(r => r.type === type);
  }, [records]);

  const getRecordsByType = useCallback((type: MetricType): HealthRecord[] => {
    return records.filter(r => r.type === type);
  }, [records]);

  const getWeeklyData = useCallback((type: MetricType) => {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    
    return records
      .filter(r => r.type === type && new Date(r.recordedAt) >= weekAgo)
      .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime())
      .map(r => ({
        date: new Date(r.recordedAt).toLocaleDateString('en-US', { weekday: 'short' }),
        value: r.value,
      }));
  }, [records]);

  return {
    records,
    addRecord,
    deleteRecord,
    getLatestByType,
    getRecordsByType,
    getWeeklyData,
  };
}
