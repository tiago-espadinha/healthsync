import { HealthRecord, Medication, Appointment } from '../types';

interface DashboardSummaryProps {
  records: HealthRecord[];
  medications: Medication[];
  appointments: Appointment[];
}

export function DashboardSummary({ records, medications, appointments }: DashboardSummaryProps) {
  const today = new Date();
  const todayStr = today.toISOString().split('T')[0];

  const recordsToday = records.filter(r => r.recordedAt.startsWith(todayStr)).length;
  const medsTaken = medications.filter(m => m.takenToday).length;
  const medsTotal = medications.length;
  const appointmentsToday = appointments.filter(a => a.date === todayStr).length;

  const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
  const recordsThisWeek = records.filter(r => new Date(r.recordedAt) >= weekAgo).length;

  return (
    <div className="glass-card dashboard-summary">
      <div className="form-section-title">Today's Summary</div>
      <div className="summary-grid">
        <div className="summary-stat">
          <div className="summary-stat__value summary-stat__value--primary">{recordsToday}</div>
          <div className="summary-stat__label">Records Today</div>
        </div>
        <div className="summary-stat">
          <div className="summary-stat__value summary-stat__value--secondary">
            {medsTotal > 0 ? `${medsTaken}/${medsTotal}` : '—'}
          </div>
          <div className="summary-stat__label">Meds Taken</div>
        </div>
        <div className="summary-stat">
          <div className="summary-stat__value summary-stat__value--success">{appointmentsToday}</div>
          <div className="summary-stat__label">Appointments Today</div>
        </div>
        <div className="summary-stat">
          <div className="summary-stat__value">{recordsThisWeek}</div>
          <div className="summary-stat__label">This Week</div>
        </div>
      </div>
    </div>
  );
}
