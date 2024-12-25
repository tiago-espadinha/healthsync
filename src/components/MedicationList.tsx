import { Medication } from '../types';

interface MedicationListProps {
  medications: Medication[];
  onToggleTaken: (id: string) => void;
  onDelete: (id: string) => void;
}

function formatTime(timeStr: string): string {
  const [hours, minutes] = timeStr.split(':');
  const h = parseInt(hours);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${minutes} ${ampm}`;
}

export function MedicationList({ medications, onToggleTaken, onDelete }: MedicationListProps) {
  if (medications.length === 0) {
    return (
      <div className="glass-card mt-6">
        <div className="form-section-title">Medication Reminders</div>
        <p className="text-muted text-sm">No medications added yet.</p>
      </div>
    );
  }

  return (
    <div className="glass-card mt-6">
      <div className="form-section-title">Medication Reminders</div>
      <div className="medication-list">
        {medications.map((med, idx) => (
          <div
            key={med.id}
            className={`medication-item ${idx < medications.length - 1 ? 'medication-item--bordered' : ''}`}
          >
            <div className="medication-item__left">
              <button
                onClick={() => onToggleTaken(med.id)}
                className={`medication-checkbox ${med.takenToday ? 'medication-checkbox--checked' : ''}`}
                aria-label={`Mark ${med.name} as ${med.takenToday ? 'not taken' : 'taken'}`}
              >
                {med.takenToday && <span className="medication-checkbox__mark">✓</span>}
              </button>
              <span className={med.takenToday ? 'medication-item__name--taken' : ''}>
                {med.name}
              </span>
              {med.dosage && (
                <span className="text-muted text-xs">({med.dosage})</span>
              )}
            </div>
            <div className="medication-item__right">
              <span className="text-muted text-sm">{formatTime(med.time)}</span>
              <button onClick={() => onDelete(med.id)} className="btn-danger">
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
