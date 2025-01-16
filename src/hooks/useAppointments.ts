import { useCallback, useEffect } from 'react';
import { type Appointment, type RecurrencePattern } from '../types';
import { useAccountCollection } from './useAccountCollection';
import { useAuth } from './useAuth';
import * as api from '../services/supabaseService';

export function useAppointments() {
  const { user, isOnline, loading } = useAuth();
  const { items: appointments, setItems: setAppointments, isCurrent } = useAccountCollection<Appointment>('appointments', false, true);

  // Sync from Supabase when user logs in
  useEffect(() => {
    if (loading) return;
    if (user && isOnline) {
      let active = true;
      api.fetchAppointments()
        .then(rows => { if (active) setAppointments(rows); })
        .catch(console.error);
      return () => { active = false; };
    }
  }, [user, isOnline, loading, setAppointments]);

  const addAppointment = useCallback(async (
    doctorName: string,
    type: Appointment['type'],
    date: string,
    time: string,
    recurrence: RecurrencePattern = 'none'
  ) => {
    if (!isCurrent()) return;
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
  }, [user, isOnline, setAppointments, isCurrent]);

  const deleteAppointment = useCallback(async (id: string) => {
    if (!isCurrent()) return;
    if (user && isOnline) {
      try {
        await api.deleteAppointment(id);
      } catch (err) {
        console.error('Failed to delete appointment:', err);
        return;
      }
    }
    setAppointments(prev => prev.filter(a => a.id !== id));
  }, [user, isOnline, setAppointments, isCurrent]);

  const updateStatus = useCallback(async (id: string, status: Appointment['status']) => {
    if (!isCurrent()) return;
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
  }, [user, isOnline, setAppointments, isCurrent]);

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
