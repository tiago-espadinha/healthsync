import { useCallback } from 'react';
import { type SymptomEntry, type SymptomSeverity } from '../types';
import { useAccountCollection } from './useAccountCollection';

export function useSymptoms() {
  const { items: symptoms, setItems: setSymptoms, isCurrent } = useAccountCollection<SymptomEntry>('symptoms', true, true);

  const addSymptom = useCallback((name: string, severity: SymptomSeverity, notes?: string) => {
    if (!isCurrent()) return;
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
  }, [isCurrent, setSymptoms]);

  const deleteSymptom = useCallback((id: string) => {
    if (!isCurrent()) return;
    setSymptoms(prev => prev.filter(s => s.id !== id));
  }, [isCurrent, setSymptoms]);

  return {
    symptoms,
    addSymptom,
    deleteSymptom,
  };
}
