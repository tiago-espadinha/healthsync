import { useMemo, useState } from 'react';
import { Appointment } from '../types';

interface CalendarViewProps {
  appointments: Appointment[];
  onSelectDate?: (date: string) => void;
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

export function CalendarView({ appointments, onSelectDate }: CalendarViewProps) {
  const today = new Date();
  const [viewDate, setViewDate] = useState({ month: today.getMonth(), year: today.getFullYear() });

  const { month, year } = viewDate;

  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfMonth(year, month);

  const monthName = new Date(year, month).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const appointmentDates = useMemo(() => {
    const dates = new Set<number>();
    appointments.forEach(apt => {
      const d = new Date(apt.date + 'T00:00:00');
      if (d.getMonth() === month && d.getFullYear() === year) {
        dates.add(d.getDate());
      }
    });
    return dates;
  }, [appointments, month, year]);

  const days: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) days.push(null);
  for (let i = 1; i <= daysInMonth; i++) days.push(i);

  const todayDate = today.getDate();
  const isCurrentMonth = today.getMonth() === month && today.getFullYear() === year;

  const prevMonth = () => {
    setViewDate(prev => {
      if (prev.month === 0) return { month: 11, year: prev.year - 1 };
      return { month: prev.month - 1, year: prev.year };
    });
  };

  const nextMonth = () => {
    setViewDate(prev => {
      if (prev.month === 11) return { month: 0, year: prev.year + 1 };
      return { month: prev.month + 1, year: prev.year };
    });
  };

  return (
    <div className="glass-card">
      <div className="calendar__header">
        <button
          onClick={prevMonth}
          className="calendar__nav-btn"
          aria-label="Previous month"
        >
          ‹
        </button>
        <div className="form-section-title">{monthName}</div>
        <button
          onClick={nextMonth}
          className="calendar__nav-btn"
          aria-label="Next month"
        >
          ›
        </button>
      </div>

      <div className="calendar__weekdays">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
          <div key={d} className="calendar__weekday">{d}</div>
        ))}
      </div>

      <div className="calendar__grid">
        {days.map((day, idx) => {
          if (day === null) return <div key={`empty-${idx}`} />;

          const isToday = isCurrentMonth && day === todayDate;
          const hasAppointment = appointmentDates.has(day);
          const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

          return (
            <button
              key={day}
              onClick={() => onSelectDate?.(dateStr)}
              className={`calendar__day ${isToday ? 'calendar__day--today' : ''}`}
              aria-label={`${monthName} ${day}${hasAppointment ? ', has appointment' : ''}`}
            >
              {day}
              {hasAppointment && (
                <span className="calendar__dot" />
              )}
            </button>
          );
        })}
      </div>

      {appointmentDates.size > 0 && (
        <div className="calendar__footer">
          <span className="calendar__legend">
            <span className="calendar__dot calendar__dot--inline" />
            {appointmentDates.size} day{appointmentDates.size > 1 ? 's' : ''} with appointments
          </span>
        </div>
      )}
    </div>
  );
}
