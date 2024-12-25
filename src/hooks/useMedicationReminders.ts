import { useEffect, useRef, useCallback, useState } from 'react';
import { Medication } from '../types';
import { sendNotification, getNotificationPermission } from '../services/notificationService';

export function useMedicationReminders(medications: Medication[]) {
  const [enabled, setEnabled] = useState<boolean>(() => {
    return localStorage.getItem('healthsync_reminders_enabled') === 'true';
  });
  const notifiedRef = useRef<Set<string>>(new Set());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const toggleReminders = useCallback((value: boolean) => {
    setEnabled(value);
    localStorage.setItem('healthsync_reminders_enabled', String(value));
  }, []);

  const checkReminders = useCallback(() => {
    if (!enabled) return;
    if (getNotificationPermission() !== 'granted') return;

    const now = new Date();
    const currentHours = now.getHours();
    const currentMinutes = now.getMinutes();
    const todayKey = now.toISOString().split('T')[0];

    medications.forEach(med => {
      if (med.takenToday) return;

      const [medHours, medMinutes] = med.time.split(':').map(Number);
      const notifyKey = `${med.id}_${todayKey}`;

      if (notifiedRef.current.has(notifyKey)) return;

      // Notify if current time is within 5 minutes after scheduled time
      const medTotalMinutes = medHours * 60 + medMinutes;
      const currentTotalMinutes = currentHours * 60 + currentMinutes;
      const diff = currentTotalMinutes - medTotalMinutes;

      if (diff >= 0 && diff <= 5) {
        sendNotification(`💊 Medication Reminder`, {
          body: `Time to take ${med.name}${med.dosage ? ` (${med.dosage})` : ''}`,
          tag: notifyKey,
        });
        notifiedRef.current.add(notifyKey);
      }
    });
  }, [medications, enabled]);

  // Reset notified set at midnight
  useEffect(() => {
    const resetAtMidnight = () => {
      const now = new Date();
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(0, 0, 0, 0);
      const msUntilMidnight = tomorrow.getTime() - now.getTime();

      return setTimeout(() => {
        notifiedRef.current.clear();
      }, msUntilMidnight);
    };

    const timeout = resetAtMidnight();
    return () => clearTimeout(timeout);
  }, []);

  // Check every 30 seconds
  useEffect(() => {
    if (enabled) {
      checkReminders(); // check immediately
      intervalRef.current = setInterval(checkReminders, 30000);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [enabled, checkReminders]);

  return {
    remindersEnabled: enabled,
    toggleReminders,
  };
}
