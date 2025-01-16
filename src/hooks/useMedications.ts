import { useCallback, useEffect } from 'react';
import { type Medication } from '../types';
import { useAccountCollection } from './useAccountCollection';
import { useAuth } from './useAuth';
import * as api from '../services/supabaseService';

export function useMedications() {
  const { user, isOnline, loading } = useAuth();
  const { items: medications, setItems: setMedications, isCurrent } = useAccountCollection<Medication>('medications', false, true);

  // Sync from Supabase when user logs in
  useEffect(() => {
    if (loading) return;
    if (user && isOnline) {
      let active = true;
      api.fetchMedications()
        .then(rows => { if (active) setMedications(rows); })
        .catch(console.error);
      return () => { active = false; };
    }
  }, [user, isOnline, loading, setMedications]);

  const addMedication = useCallback(async (name: string, time: string, dosage?: string) => {
    if (!isCurrent()) return;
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
  }, [user, isOnline, setMedications, isCurrent]);

  const deleteMedication = useCallback(async (id: string) => {
    if (!isCurrent()) return;
    if (user && isOnline) {
      try {
        await api.deleteMedication(id);
      } catch (err) {
        console.error('Failed to delete medication:', err);
        return;
      }
    }
    setMedications(prev => prev.filter(m => m.id !== id));
  }, [user, isOnline, setMedications, isCurrent]);

  const toggleTaken = useCallback(async (id: string) => {
    if (!isCurrent()) return;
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
  }, [medications, user, isOnline, setMedications, isCurrent]);

  const resetDaily = useCallback(async () => {
    if (!isCurrent()) return;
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
  }, [user, isOnline, setMedications, isCurrent]);

  return {
    medications,
    addMedication,
    deleteMedication,
    toggleTaken,
    resetDaily,
  };
}
