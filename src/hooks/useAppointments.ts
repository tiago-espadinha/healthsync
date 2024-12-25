import { useState, useCallback, useEffect } from 'react';
import { type Appointment, type RecurrencePattern } from '../types';
import { loadFromStorage, saveToStorage } from '../services/storage';

export function useAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>(() =>
    loadFromStorage<Appointment>('appointments')
  );

  useEffect(() => {
    saveToStorage('appointments', appointments);
  }, [appointments]);

  const addAppointment = useCallback((
    doctorName: string,
    type: Appointment['type'],
    date: string,
    time: string,
    recurrence: RecurrencePattern = 'none'
  ) => {
    const now = new Date().toISOString();
    const appointment: Appointment = {
      id: crypto.randomUUID(),
      doctorName,
      type,
      date,
      time,
      status: 'scheduled',
      recurrence,
      createdAt: now,
      updatedAt: now,
    };
    setAppointments(prev => [...prev, appointment]);
  }, []);

  const deleteAppointment = useCallback((id: string) => {
    setAppointments(prev => prev.filter(a => a.id !== id));
  }, []);

  const updateStatus = useCallback((id: string, status: Appointment['status']) => {
    setAppointments(prev =>
      prev.map(a =>
        a.id === id ? { ...a, status, updatedAt: new Date().toISOString() } : a
      )
    );
  }, []);

  const getUpcoming = useCallback((): Appointment[] => {
    const now = new Date();
    return appointments
      .filter(a => {
        const appointmentDate = new Date(`${a.date}T${a.time}`);
        return appointmentDate >= now && a.status !== 'cancelled' && a.status !== 'completed';
      })
      .sort((a, b) => new Date(`${a.date}T${a.time}`).getTime() - new Date(`${b.date}T${b.time}`).getTime());
  }, [appointments]);

  return {
    appointments,
    addAppointment,
    deleteAppointment,
    updateStatus,
    getUpcoming,
  };
}
