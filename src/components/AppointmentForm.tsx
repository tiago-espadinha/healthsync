import { useState } from 'react';
import { Appointment, APPOINTMENT_TYPES, RecurrencePattern } from '../types';

interface AppointmentFormProps {
  onSubmit: (doctorName: string, type: Appointment['type'], date: string, time: string, recurrence: RecurrencePattern) => void;
}

export function AppointmentForm({ onSubmit }: AppointmentFormProps) {
  const [doctorName, setDoctorName] = useState('');
  const [type, setType] = useState<Appointment['type']>('general');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrencePattern>('none');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorName.trim() || !date || !time) return;
    onSubmit(doctorName.trim(), type, date, time, recurrence);
    setDoctorName('');
    setDate('');
    setTime('');
    setRecurrence('none');
  };

  return (
    <div className="glass-card">
      <div className="form-section-title">Schedule Appointment</div>
      <form onSubmit={handleSubmit} className="form-group">
        <input
          type="text"
          placeholder="Doctor Name"
          value={doctorName}
          onChange={(e) => setDoctorName(e.target.value)}
          className="glass-input"
          required
        />
        <select
          value={type}
          onChange={(e) => setType(e.target.value as Appointment['type'])}
          className="glass-input"
          aria-label="Appointment type"
        >
          {APPOINTMENT_TYPES.map(t => (
            <option key={t} value={t}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
              {t === 'general' ? ' Checkup' : ''}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="glass-input"
          aria-label="Appointment date"
          required
        />
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="glass-input"
          aria-label="Appointment time"
          required
        />
        <select
          value={recurrence}
          onChange={(e) => setRecurrence(e.target.value as RecurrencePattern)}
          className="glass-input"
          aria-label="Recurrence pattern"
        >
          <option value="none">No Recurrence</option>
          <option value="weekly">Weekly</option>
          <option value="biweekly">Every 2 Weeks</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
        <button type="submit" className="btn-primary">
          Schedule
        </button>
      </form>
    </div>
  );
}
