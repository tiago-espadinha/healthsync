import { useState, useCallback, useEffect } from 'react';
import { type HealthRecord, type MetricType } from '../types';
import { loadFromStorage, saveToStorage } from '../services/storage';
import { useAuth } from './useAuth';
import * as api from '../services/supabaseService';

export function useHealthRecords() {
  const { user, isOnline } = useAuth();
  const [records, setRecords] = useState<HealthRecord[]>(() =>
    loadFromStorage<HealthRecord>('healthRecords')
  );
  const [syncedUser, setSyncedUser] = useState<typeof user>(null);
  const syncing = Boolean(user && isOnline && syncedUser !== user);

  // Derive loading from the current auth user; ignore responses from an old session.
  useEffect(() => {
    if (!user || !isOnline) return;
    let active = true;
    api.fetchHealthRecords()
      .then(records => { if (active) setRecords(records); })
      .catch(console.error)
      .finally(() => { if (active) setSyncedUser(user); });
    return () => { active = false; };
  }, [user, isOnline]);

  // Persist to localStorage when offline
  useEffect(() => {
    if (!user) {
      saveToStorage('healthRecords', records);
    }
  }, [records, user]);

  const addRecord = useCallback(async (type: MetricType, value: number, secondaryValue?: number) => {
    const unitMap: Record<MetricType, string> = {
      weight: 'kg',
      blood_pressure: 'mmHg',
      sleep: 'hours',
      heart_rate: 'BPM',
      steps: 'steps',
    };

    if (user && isOnline) {
      try {
        const record = await api.createHealthRecord(user.id, type, value, unitMap[type], secondaryValue);
        setRecords(prev => [record, ...prev]);
      } catch (err) {
        console.error('Failed to create health record:', err);
      }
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
      setRecords(prev => [record, ...prev]);
    }
  }, [user, isOnline]);

  const deleteRecord = useCallback(async (id: string) => {
    if (user && isOnline) {
      try {
        await api.deleteHealthRecord(id);
      } catch (err) {
        console.error('Failed to delete health record:', err);
        return;
      }
    }
    setRecords(prev => prev.filter(r => r.id !== id));
  }, [user, isOnline]);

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
