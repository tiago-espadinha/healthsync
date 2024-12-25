import { MedicationForm } from '../components/MedicationForm';
import { MedicationList } from '../components/MedicationList';
import { Medication } from '../types';
import { requestNotificationPermission, isNotificationSupported, getNotificationPermission } from '../services/notificationService';

interface MedicationPageProps {
  medications: Medication[];
  onAddMedication: (name: string, time: string, dosage?: string) => void;
  onDeleteMedication: (id: string) => void;
  onToggleTaken: (id: string) => void;
  onResetDaily: () => void;
  remindersEnabled: boolean;
  onToggleReminders: (enabled: boolean) => void;
}

export function MedicationPage({
  medications,
  onAddMedication,
  onDeleteMedication,
  onToggleTaken,
  onResetDaily,
  remindersEnabled,
  onToggleReminders,
}: MedicationPageProps) {
  const takenCount = medications.filter(m => m.takenToday).length;
  const totalCount = medications.length;
  const notifSupported = isNotificationSupported();
  const notifPermission = notifSupported ? getNotificationPermission() : 'denied';

  const handleToggleReminders = async () => {
    if (!remindersEnabled) {
      const perm = await requestNotificationPermission();
      if (perm === 'granted') {
        onToggleReminders(true);
      }
    } else {
      onToggleReminders(false);
    }
  };

  return (
    <div className="page-grid">
      <div>
        <MedicationForm onSubmit={onAddMedication} />

        {/* Reminders Card */}
        <div className="glass-card mt-6">
          <div className="form-section-title">Reminders</div>
          <div className="flex-between">
            <div>
              <div className="text-sm">Medication reminders</div>
              <div className="text-muted text-xs">
                {!notifSupported
                  ? 'Notifications not supported in this browser'
                  : notifPermission === 'denied'
                  ? 'Notification permission denied'
                  : remindersEnabled
                  ? 'You will be notified at medication times'
                  : 'Enable to get notified'}
              </div>
            </div>
            <button
              onClick={handleToggleReminders}
              disabled={!notifSupported || notifPermission === 'denied'}
              className={`toggle-switch ${remindersEnabled ? 'toggle-switch--on' : ''}`}
              role="switch"
              aria-checked={remindersEnabled}
              aria-label="Toggle medication reminders"
            >
              <span className="toggle-switch__knob" />
            </button>
          </div>
        </div>

        {totalCount > 0 && (
          <div className="glass-card mt-6">
            <div className="form-section-title">Today's Progress</div>
            <div className="flex-between mb-3">
              <span className="text-muted text-sm">
                {takenCount} of {totalCount} taken
              </span>
              <span className="text-secondary font-bold">
                {totalCount > 0 ? Math.round((takenCount / totalCount) * 100) : 0}%
              </span>
            </div>
            <div className="progress-bar">
              <div
                className="progress-bar__fill"
                style={{ width: `${totalCount > 0 ? (takenCount / totalCount) * 100 : 0}%` }}
              />
            </div>
            <button
              onClick={onResetDaily}
              className="btn-ghost mt-4"
            >
              Reset daily progress
            </button>
          </div>
        )}
      </div>
      <div>
        <MedicationList
          medications={medications}
          onToggleTaken={onToggleTaken}
          onDelete={onDeleteMedication}
        />
      </div>
    </div>
  );
}
