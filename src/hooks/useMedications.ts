import { useState, useCallback, useEffect } from 'react';
import { type Medication } from '../types';
import { loadFromStorage, saveToStorage } from '../services/storage';

export function useMedications() {
  const [medications, setMedications] = useState<Medication[]>(() =>
    loadFromStorage<Medication>('medications')
  );

  useEffect(() => {
    saveToStorage('medications', medications);
  }, [medications]);

  const addMedication = useCallback((name: string, time: string, dosage?: string) => {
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
  }, []);

  const deleteMedication = useCallback((id: string) => {
    setMedications(prev => prev.filter(m => m.id !== id));
  }, []);

  const toggleTaken = useCallback((id: string) => {
    setMedications(prev =>
      prev.map(m =>
        m.id === id ? { ...m, takenToday: !m.takenToday, updatedAt: new Date().toISOString() } : m
      )
    );
  }, []);

  const resetDaily = useCallback(() => {
    setMedications(prev =>
      prev.map(m => ({ ...m, takenToday: false, updatedAt: new Date().toISOString() }))
    );
  }, []);

  return {
    medications,
    addMedication,
    deleteMedication,
    toggleTaken,
    resetDaily,
  };
}
