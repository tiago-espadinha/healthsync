import { AppointmentForm } from '../components/AppointmentForm';
import { AppointmentList } from '../components/AppointmentList';
import { CalendarView } from '../components/CalendarView';
import { Appointment, RecurrencePattern } from '../types';

interface AppointmentsPageProps {
  appointments: Appointment[];
  upcomingAppointments: Appointment[];
  onAddAppointment: (doctorName: string, type: Appointment['type'], date: string, time: string, recurrence: RecurrencePattern) => void;
  onDeleteAppointment: (id: string) => void;
  onUpdateStatus: (id: string, status: Appointment['status']) => void;
  searchQuery?: string;
}

export function AppointmentsPage({
  appointments,
  upcomingAppointments,
  onAddAppointment,
  onDeleteAppointment,
  onUpdateStatus,
  searchQuery = '',
}: AppointmentsPageProps) {
  const pastAppointments = appointments.filter(
    a => a.status === 'completed' || a.status === 'cancelled'
  );

  const filteredUpcoming = searchQuery
    ? upcomingAppointments.filter(a =>
        a.doctorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.type.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : upcomingAppointments;

  return (
    <div className="page-grid">
      <div>
        <AppointmentForm onSubmit={onAddAppointment} />
        <div className="mt-6">
          <CalendarView appointments={appointments} />
        </div>
      </div>
      <div>
        <AppointmentList
          appointments={filteredUpcoming}
          onDelete={onDeleteAppointment}
          onUpdateStatus={onUpdateStatus}
        />
        {pastAppointments.length > 0 && (
          <div className="glass-card mt-6">
            <div className="form-section-title">Past Appointments</div>
            <div className="list-container">
              {pastAppointments.map(apt => (
                <div key={apt.id} className="list-item list-item--faded">
                  <div>
                    <div className="list-item__title">{apt.doctorName}</div>
                    <small className="text-muted">
                      {new Date(apt.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </small>
                  </div>
                  <span className={`badge ${apt.status === 'cancelled' ? 'badge-danger' : ''}`}>
                    {apt.status.charAt(0).toUpperCase() + apt.status.slice(1)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
