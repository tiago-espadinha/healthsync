import { useCallback, useEffect, useState } from 'react';
import { type HealthRecord, type MetricType } from '../types';
import { useAccountCollection } from './useAccountCollection';
import { saveToStorage } from '../services/storage';
import { useAuth } from './useAuth';
import * as api from '../services/supabaseService';

export function useHealthRecords() {
  const { user, isOnline, loading } = useAuth();
  const { items: records, setItems: setRecords, isCurrent } = useAccountCollection<HealthRecord>('healthRecords', false, false);
  const [syncedScope, setSyncedScope] = useState<typeof setRecords | null>(null);
  const syncing = Boolean(user && isOnline && syncedScope !== setRecords);

  // Derive loading from the current auth user; ignore responses from an old session.
  useEffect(() => {
    if (loading || !user || !isOnline) return;
    let active = true;
    api.fetchHealthRecords()
      .then(records => { if (active) setRecords(records); })
      .catch(console.error)
      .finally(() => { if (active) setSyncedScope(() => setRecords); });
    return () => { active = false; };
  }, [user, isOnline, loading, setRecords]);

  const addRecord = useCallback(async (type: MetricType, value: number, secondaryValue?: number) => {
    if (!isCurrent()) return;
    const unitMap: Record<MetricType, string> = {
      weight: 'kg',
      blood_pressure: 'mmHg',
      sleep: 'hours',
      heart_rate: 'BPM',
      steps: 'steps',
    };

    if (user && isOnline) {
      const record = await api.createHealthRecord(user.id, type, value, unitMap[type], secondaryValue);
      if (!isCurrent()) throw new Error('Session changed while saving.');
      setRecords(prev => [record, ...prev]);
    } else {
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
      const nextRecords = [record, ...records];
      // Do not publish a guest record until its durable write succeeds.
      if (!user) saveToStorage('healthRecords', nextRecords);
      setRecords(nextRecords);
    }
  }, [user, isOnline, records, setRecords, isCurrent]);

  const deleteRecord = useCallback(async (id: string) => {
    if (!isCurrent()) return;
    if (user && isOnline) {
      try {
        await api.deleteHealthRecord(id);
      } catch (err) {
        console.error('Failed to delete health record:', err);
        return;
      }
    }
    const nextRecords = records.filter(r => r.id !== id);
    if (!user) {
      try {
        saveToStorage('healthRecords', nextRecords);
      } catch (err) {
        console.error('Failed to delete local health record:', err);
        return;
      }
    }
    setRecords(prev => prev.filter(r => r.id !== id));
  }, [user, isOnline, records, setRecords, isCurrent]);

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
    syncing,
  };
}
