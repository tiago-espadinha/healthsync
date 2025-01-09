import { useState, useCallback, useEffect } from 'react';
import { type Appointment, type RecurrencePattern } from '../types';
import { loadFromStorage, saveToStorage } from '../services/storage';
import { useAuth } from './useAuth';
import * as api from '../services/supabaseService';

export function useAppointments() {
  const { user, isOnline } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>(() =>
    loadFromStorage<Appointment>('appointments')
  );

  // Sync from Supabase when user logs in
  useEffect(() => {
    if (user && isOnline) {
      api.fetchAppointments()
        .then(setAppointments)
        .catch(console.error);
    }
  }, [user, isOnline]);

  // Persist to localStorage when offline
  useEffect(() => {
    if (!user) {
      saveToStorage('appointments', appointments);
    }
  }, [appointments, user]);

  const addAppointment = useCallback(async (
    doctorName: string,
    type: Appointment['type'],
    date: string,
    time: string,
    recurrence: RecurrencePattern = 'none'
  ) => {
    if (user && isOnline) {
      try {
        const appointment = await api.createAppointment(user.id, doctorName, type, date, time, recurrence);
        setAppointments(prev => [...prev, appointment]);
      } catch (err) {
        console.error('Failed to create appointment:', err);
      }
    } else {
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
    }
  }, [user, isOnline]);

  const deleteAppointment = useCallback(async (id: string) => {
    if (user && isOnline) {
      try {
        await api.deleteAppointment(id);
      } catch (err) {
        console.error('Failed to delete appointment:', err);
        return;
      }
    }
    setAppointments(prev => prev.filter(a => a.id !== id));
  }, [user, isOnline]);

  const updateStatus = useCallback(async (id: string, status: Appointment['status']) => {
    if (user && isOnline) {
      try {
        await api.updateAppointmentStatus(id, status);
      } catch (err) {
        console.error('Failed to update appointment status:', err);
        return;
      }
    }
    setAppointments(prev =>
      prev.map(a =>
        a.id === id ? { ...a, status, updatedAt: new Date().toISOString() } : a
      )
    );
  }, [user, isOnline]);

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
