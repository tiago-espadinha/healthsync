import { type HealthRecord, METRIC_CONFIG } from '../types';
import { EmptyState } from './EmptyState';

interface HealthRecordListProps {
  records: HealthRecord[];
  onDelete: (id: string) => void;
}

function formatValue(record: HealthRecord): string {
  if (record.type === 'blood_pressure' && record.secondaryValue) {
    return `${record.value}/${record.secondaryValue}`;
  }
  if (record.type === 'steps') {
    return record.value.toLocaleString();
  }
  return record.value.toString();
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function HealthRecordList({ records, onDelete }: HealthRecordListProps) {
  if (records.length === 0) {
    return (
      <div className="glass-card mt-6">
        <div className="form-section-title">Health History</div>
        <EmptyState
          icon="📊"
          title="No records yet"
          description="Add your first health record to start tracking your wellness journey."
        />
      </div>
    );
  }

  return (
    <div className="glass-card mt-6">
      <div className="form-section-title">Health History</div>
      <div className="list-container">
        {records.slice(0, 20).map(record => {
          const config = METRIC_CONFIG[record.type];
          return (
            <div key={record.id} className="list-item">
              <div className="list-item__left">
                <span className="list-item__icon">{config.icon}</span>
                <div>
                  <div className="list-item__title">{config.label}</div>
                  <small className="text-muted">{formatDate(record.recordedAt)}</small>
                </div>
              </div>
              <div className="list-item__actions">
                <span className="font-bold">
                  {formatValue(record)} <span className="text-muted text-xs">{record.unit}</span>
                </span>
                <button onClick={() => onDelete(record.id)} className="btn-danger">
                  ✕
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
