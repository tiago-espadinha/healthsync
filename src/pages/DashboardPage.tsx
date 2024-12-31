import { MetricCard } from '../components/MetricCard';
import { WeeklyChart } from '../components/WeeklyChart';
import { AppointmentForm } from '../components/AppointmentForm';
import { AppointmentList } from '../components/AppointmentList';
import { MedicationList } from '../components/MedicationList';
import { DashboardSummary } from '../components/DashboardSummary';
import { HealthRecord, Appointment, Medication, RecurrencePattern } from '../types';
import { generateHealthReport } from '../utils/reportGenerator';

interface DashboardPageProps {
  records: HealthRecord[];
  appointments: Appointment[];
  medications: Medication[];
  getLatestByType: (type: HealthRecord['type']) => HealthRecord | undefined;
  getWeeklyData: (type: HealthRecord['type']) => { date: string; value: number }[];
  onAddAppointment: (doctorName: string, type: Appointment['type'], date: string, time: string, recurrence: RecurrencePattern) => void;
  onDeleteAppointment: (id: string) => void;
  onUpdateAppointmentStatus: (id: string, status: Appointment['status']) => void;
  onToggleMedication: (id: string) => void;
  onDeleteMedication: (id: string) => void;
  upcomingAppointments: Appointment[];
}

export function DashboardPage({
  records,
  appointments,
  medications,
  getLatestByType,
  getWeeklyData,
  onAddAppointment,
  onDeleteAppointment,
  onUpdateAppointmentStatus,
  onToggleMedication,
  onDeleteMedication,
  upcomingAppointments,
}: DashboardPageProps) {
  const heartRate = getLatestByType('heart_rate');
  const bp = getLatestByType('blood_pressure');
  const sleep = getLatestByType('sleep');
  const steps = getLatestByType('steps');

  const heartRateData = getWeeklyData('heart_rate');

  return (
    <>
      <DashboardSummary records={records} medications={medications} appointments={appointments} />

      <div className="flex-between mt-6 mb-4">
        <span></span>
        <button
          onClick={() => generateHealthReport({ records, appointments, medications })}
          className="btn-outline"
        >
          📄 Export PDF Report
        </button>
      </div>

      <div className="metrics-grid">
        <MetricCard
          title="Heart Rate"
          value={heartRate ? `${heartRate.value} BPM` : '-- BPM'}
          change={heartRate ? '↑ Stable' : 'No data'}
          changeType={heartRate ? 'positive' : 'neutral'}
        />
        <MetricCard
          title="Blood Pressure"
          value={bp ? `${bp.value}/${bp.secondaryValue || '--'}` : '--/--'}
          change={bp ? 'Normal' : 'No data'}
          changeType={bp ? 'positive' : 'neutral'}
        />
        <MetricCard
          title="Sleep"
          value={sleep ? `${sleep.value}h` : '-- h'}
          change={sleep ? '↑ Good' : 'No data'}
          changeType={sleep ? 'positive' : 'neutral'}
        />
        <MetricCard
          title="Steps Today"
          value={steps ? steps.value.toLocaleString() : '--'}
          change={steps ? `Goal ${Math.min(100, Math.round((steps.value / 10000) * 100))}%` : 'No data'}
          changeType={steps ? 'positive' : 'neutral'}
        />
      </div>

      <div className="page-grid--dashboard">
        <div>
          <WeeklyChart data={heartRateData} title="Weekly Health Trend" />
          <MedicationList
            medications={medications}
            onToggleTaken={onToggleMedication}
            onDelete={onDeleteMedication}
          />
        </div>

        <div>
          <AppointmentForm onSubmit={onAddAppointment} />
          <AppointmentList
            appointments={upcomingAppointments}
            onDelete={onDeleteAppointment}
            onUpdateStatus={onUpdateAppointmentStatus}
          />
        </div>
      </div>
    </>
  );
}
