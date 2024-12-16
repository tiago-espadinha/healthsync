import { useState } from 'react';
import { MetricType, METRIC_CONFIG } from '../types';

interface HealthMetricFormProps {
  onSubmit: (type: MetricType, value: number, secondaryValue?: number) => void;
}

export function HealthMetricForm({ onSubmit }: HealthMetricFormProps) {
  const [type, setType] = useState<MetricType>('heart_rate');
  const [value, setValue] = useState('');
  const [secondaryValue, setSecondaryValue] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numValue = parseFloat(value);
    if (isNaN(numValue) || numValue <= 0) return;

    const numSecondary = secondaryValue ? parseFloat(secondaryValue) : undefined;
    onSubmit(type, numValue, numSecondary);
    setValue('');
    setSecondaryValue('');
  };

  return (
    <div className="glass-card">
      <div className="form-section-title">Add Health Record</div>
      <form onSubmit={handleSubmit} className="form-group">
        <select
          value={type}
          onChange={(e) => setType(e.target.value as MetricType)}
          className="glass-input"
        >
          {Object.entries(METRIC_CONFIG).map(([key, config]) => (
            <option key={key} value={key}>
              {config.icon} {config.label}
            </option>
          ))}
        </select>

        <div className="form-row">
          <input
            type="number"
            step="any"
            min="0"
            placeholder={`Value (${METRIC_CONFIG[type].unit})`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="glass-input"
            required
          />
          {type === 'blood_pressure' && (
            <input
              type="number"
              step="1"
              min="0"
              placeholder="Diastolic"
              value={secondaryValue}
              onChange={(e) => setSecondaryValue(e.target.value)}
              className="glass-input"
            />
          )}
        </div>

        <button type="submit" className="btn-primary">
          Add Record
        </button>
      </form>
    </div>
  );
}
