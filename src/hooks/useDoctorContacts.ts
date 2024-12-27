import { useState, useCallback, useEffect } from 'react';
import { type DoctorContact } from '../types';
import { loadFromStorage, saveToStorage } from '../services/storage';

export function useDoctorContacts() {
  const [contacts, setContacts] = useState<DoctorContact[]>(() =>
    loadFromStorage<DoctorContact>('doctorContacts')
  );

  useEffect(() => {
    saveToStorage('doctorContacts', contacts);
  }, [contacts]);

  const addContact = useCallback((data: Omit<DoctorContact, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const contact: DoctorContact = {
      ...data,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    setContacts(prev => [...prev, contact]);
  }, []);

  const deleteContact = useCallback((id: string) => {
    setContacts(prev => prev.filter(c => c.id !== id));
  }, []);

  const updateContact = useCallback((id: string, data: Partial<Omit<DoctorContact, 'id' | 'createdAt' | 'updatedAt'>>) => {
    setContacts(prev =>
      prev.map(c =>
        c.id === id ? { ...c, ...data, updatedAt: new Date().toISOString() } : c
      )
    );
  }, []);

  return {
    contacts,
    addContact,
    deleteContact,
    updateContact,
  };
}
