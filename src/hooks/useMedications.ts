import { useState, useCallback, useEffect } from 'react';
import { type Medication } from '../types';
import { loadFromStorage, saveToStorage } from '../services/storage';
import { useAuth } from './useAuth';
import * as api from '../services/supabaseService';

export function useMedications() {
  const { user, isOnline } = useAuth();
  const [medications, setMedications] = useState<Medication[]>(() =>
    loadFromStorage<Medication>('medications')
  );

  // Sync from Supabase when user logs in
  useEffect(() => {
    if (user && isOnline) {
      api.fetchMedications()
        .then(setMedications)
        .catch(console.error);
    }
  }, [user, isOnline]);

  // Persist to localStorage when offline
  useEffect(() => {
    if (!user) {
      saveToStorage('medications', medications);
    }
  }, [medications, user]);

  const addMedication = useCallback(async (name: string, time: string, dosage?: string) => {
    if (user && isOnline) {
      try {
        const medication = await api.createMedication(user.id, name, time, dosage);
        setMedications(prev => [...prev, medication]);
      } catch (err) {
        console.error('Failed to create medication:', err);
      }
    } else {
      const now = new Date().toISOString();
      const medication: Medication = {
        id: crypto.randomUUID(),
        name,
        time,
        dosage,
        takenToday: false,
        createdAt: now,
        updatedAt: now,
      };
      setMedications(prev => [...prev, medication]);
    }
  }, [user, isOnline]);

  const deleteMedication = useCallback(async (id: string) => {
    if (user && isOnline) {
      try {
        await api.deleteMedication(id);
      } catch (err) {
        console.error('Failed to delete medication:', err);
        return;
      }
    }
    setMedications(prev => prev.filter(m => m.id !== id));
  }, [user, isOnline]);

  const toggleTaken = useCallback(async (id: string) => {
    const med = medications.find(m => m.id === id);
    if (!med) return;

    const newValue = !med.takenToday;

    if (user && isOnline) {
      try {
        await api.updateMedicationTaken(id, newValue);
      } catch (err) {
        console.error('Failed to update medication:', err);
        return;
      }
    }

    setMedications(prev =>
      prev.map(m =>
        m.id === id ? { ...m, takenToday: newValue, updatedAt: new Date().toISOString() } : m
      )
    );
  }, [medications, user, isOnline]);

  const resetDaily = useCallback(async () => {
    if (user && isOnline) {
      try {
        await api.resetMedicationsDaily();
      } catch (err) {
        console.error('Failed to reset medications:', err);
        return;
      }
    }
    setMedications(prev =>
      prev.map(m => ({ ...m, takenToday: false, updatedAt: new Date().toISOString() }))
    );
  }, [user, isOnline]);

  return {
    medications,
    addMedication,
    deleteMedication,
    toggleTaken,
    resetDaily,
  };
}
