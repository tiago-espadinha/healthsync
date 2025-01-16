import { useId, useRef, useState } from 'react';
import { type MetricType, METRIC_CONFIG } from '../types';

interface HealthMetricFormProps {
  onSubmit: (type: MetricType, value: number, secondaryValue?: number) => Promise<void>;
}

export function HealthMetricForm({ onSubmit }: HealthMetricFormProps) {
  const id = useId();
  const pending = useRef(false);
  const [type, setType] = useState<MetricType>('heart_rate');
  const [value, setValue] = useState('');
  const [secondaryValue, setSecondaryValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [invalidField, setInvalidField] = useState<'value' | 'secondary' | null>(null);
  const [saved, setSaved] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // React state alone does not guard two submissions before the next render.
    if (pending.current) return;
    const form = e.currentTarget;
    const numValue = Number(value);
    const numSecondary = Number(secondaryValue);
    setSaved(false);
    setError('');
    setInvalidField(null);

    if (!value.trim() || !Number.isFinite(numValue) || numValue <= 0) {
      setError('Enter a value greater than zero.');
      setInvalidField('value');
      form.querySelector<HTMLInputElement>('[name="value"]')?.focus();
      return;
    }
    if (type === 'blood_pressure' && (!secondaryValue.trim() || !Number.isFinite(numSecondary) || numSecondary <= 0)) {
      setError('Enter a diastolic value greater than zero.');
      setInvalidField('secondary');
      form.querySelector<HTMLInputElement>('[name="secondaryValue"]')?.focus();
      return;
    }

    pending.current = true;
    setSaving(true);
    try {
      await onSubmit(type, numValue, type === 'blood_pressure' ? numSecondary : undefined);
      setValue('');
      setSecondaryValue('');
      setSaved(true);
    } catch {
      setError('Could not save your record. Your values are kept. Try again.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="glass-card">
      <div className="form-section-title" id={`${id}-title`}>Add Health Record</div>
      <form onSubmit={handleSubmit} className="form-group" noValidate aria-labelledby={`${id}-title`} aria-busy={saving}>
        <label className="form-label" htmlFor={`${id}-type`}>Metric</label>
        <select
          id={`${id}-type`}
          value={type}
          disabled={saving}
          onChange={(e) => {
            setType(e.target.value as MetricType);
            setSecondaryValue('');
            setError('');
            setInvalidField(null);
            setSaved(false);
          }}
          className="glass-input"
        >
          {Object.entries(METRIC_CONFIG).map(([key, config]) => (
            <option key={key} value={key}>{config.icon} {config.label}</option>
          ))}
        </select>

        <label className="form-label" htmlFor={`${id}-value`}>
          {type === 'blood_pressure' ? 'Systolic' : METRIC_CONFIG[type].label} ({METRIC_CONFIG[type].unit})
        </label>
        <input
          id={`${id}-value`}
          name="value"
          type="number"
          step="any"
          min="0"
          value={value}
          onChange={(e) => { setValue(e.target.value); setSaved(false); }}
          className="glass-input"
          disabled={saving}
          required
          aria-invalid={invalidField === 'value'}
          aria-describedby={invalidField === 'value' ? `${id}-error` : undefined}
        />
        {type === 'blood_pressure' && (
          <>
            <label className="form-label" htmlFor={`${id}-secondary`}>Diastolic (mmHg)</label>
            <input
              id={`${id}-secondary`}
              name="secondaryValue"
              type="number"
              step="any"
              min="0"
              value={secondaryValue}
              onChange={(e) => { setSecondaryValue(e.target.value); setSaved(false); }}
              className="glass-input"
              disabled={saving}
              required
              aria-invalid={invalidField === 'secondary'}
              aria-describedby={invalidField === 'secondary' ? `${id}-error` : undefined}
            />
          </>
        )}

        {error && <p id={`${id}-error`} role="alert">{error}</p>}
        <p role="status" aria-live="polite">
          {saving ? 'Saving record…' : saved ? 'Record saved.' : ''}
        </p>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Add Record'}
        </button>
      </form>
    </div>
  );
}
