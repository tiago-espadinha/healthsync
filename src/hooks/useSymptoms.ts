import { useState, useCallback, useEffect } from 'react';
import { type SymptomEntry, type SymptomSeverity } from '../types';
import { loadFromStorage, saveToStorage } from '../services/storage';

export function useSymptoms() {
  const [symptoms, setSymptoms] = useState<SymptomEntry[]>(() =>
    loadFromStorage<SymptomEntry>('symptoms')
  );

  useEffect(() => {
    saveToStorage('symptoms', symptoms);
  }, [symptoms]);

  const addSymptom = useCallback((name: string, severity: SymptomSeverity, notes?: string) => {
    const now = new Date().toISOString();
    const entry: SymptomEntry = {
      id: crypto.randomUUID(),
      name,
      severity,
      notes,
      recordedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    setSymptoms(prev => [entry, ...prev]);
  }, []);

  const deleteSymptom = useCallback((id: string) => {
    setSymptoms(prev => prev.filter(s => s.id !== id));
  }, []);

  return {
    symptoms,
    addSymptom,
    deleteSymptom,
  };
}
