import { Appointment } from '../types';
import { EmptyState } from './EmptyState';

interface AppointmentListProps {
  appointments: Appointment[];
  onDelete: (id: string) => void;
  onUpdateStatus: (id: string, status: Appointment['status']) => void;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
  });
}

function formatTime(timeStr: string): string {
  const [hours, minutes] = timeStr.split(':');
  const h = parseInt(hours);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${minutes} ${ampm}`;
}

export function AppointmentList({ appointments, onDelete, onUpdateStatus }: AppointmentListProps) {
  if (appointments.length === 0) {
    return (
      <div className="glass-card mt-6">
        <div className="form-section-title">Upcoming Appointments</div>
        <EmptyState
          icon="📅"
          title="No appointments"
          description="Schedule your first appointment to stay on top of your health checkups."
        />
      </div>
    );
  }

  return (
    <div className="glass-card mt-6">
      <div className="form-section-title">Upcoming Appointments</div>
      <div className="list-container">
        {appointments.map(apt => (
          <div key={apt.id} className="list-item">
            <div>
              <strong className="list-item__title">{apt.doctorName}</strong>
              <small className="text-muted">
                {formatDate(apt.date)} • {formatTime(apt.time)}
                {apt.recurrence && apt.recurrence !== 'none' && (
                  <span className="recurrence-label">
                    🔁 {apt.recurrence.charAt(0).toUpperCase() + apt.recurrence.slice(1)}
                  </span>
                )}
              </small>
            </div>
            <div className="list-item__actions">
              <span className="badge">
                {apt.status.charAt(0).toUpperCase() + apt.status.slice(1)}
              </span>
              <select
                value={apt.status}
                onChange={(e) => onUpdateStatus(apt.id, e.target.value as Appointment['status'])}
                className="status-select"
              >
                <option value="scheduled">Scheduled</option>
                <option value="confirmed">Confirmed</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <button onClick={() => onDelete(apt.id)} className="btn-danger">
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
