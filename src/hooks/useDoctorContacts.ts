import { useCallback } from 'react';
import { type DoctorContact } from '../types';
import { useAccountCollection } from './useAccountCollection';

export function useDoctorContacts() {
  const { items: contacts, setItems: setContacts, isCurrent } = useAccountCollection<DoctorContact>('doctorContacts', true, true);

  const addContact = useCallback((data: Omit<DoctorContact, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (!isCurrent()) return;
    const now = new Date().toISOString();
    const contact: DoctorContact = {
      ...data,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    setContacts(prev => [...prev, contact]);
  }, [isCurrent, setContacts]);

  const deleteContact = useCallback((id: string) => {
    if (!isCurrent()) return;
    setContacts(prev => prev.filter(c => c.id !== id));
  }, [isCurrent, setContacts]);

  const updateContact = useCallback((id: string, data: Partial<Omit<DoctorContact, 'id' | 'createdAt' | 'updatedAt'>>) => {
    if (!isCurrent()) return;
    setContacts(prev =>
      prev.map(c =>
        c.id === id ? { ...c, ...data, updatedAt: new Date().toISOString() } : c
      )
    );
  }, [isCurrent, setContacts]);

  return {
    contacts,
    addContact,
    deleteContact,
    updateContact,
  };
}
