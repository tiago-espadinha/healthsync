import { useState } from 'react';
import { SymptomEntry, SymptomSeverity, SYMPTOM_CATEGORIES } from '../types';
import { EmptyState } from '../components/EmptyState';

interface SymptomsPageProps {
  symptoms: SymptomEntry[];
  onAddSymptom: (name: string, severity: SymptomSeverity, notes?: string) => void;
  onDeleteSymptom: (id: string) => void;
}

const SEVERITY_COLORS: Record<SymptomSeverity, string> = {
  mild: 'severity-badge--mild',
  moderate: 'severity-badge--moderate',
  severe: 'severity-badge--severe',
};

function SymptomForm({ onSubmit }: { onSubmit: (name: string, severity: SymptomSeverity, notes?: string) => void }) {
  const [name, setName] = useState<string>(SYMPTOM_CATEGORIES[0]);
  const [customName, setCustomName] = useState('');
  const [severity, setSeverity] = useState<SymptomSeverity>('mild');
  const [notes, setNotes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const symptomName = name === 'Other' ? customName.trim() : name;
    if (!symptomName) return;
    onSubmit(symptomName, severity, notes.trim() || undefined);
    setCustomName('');
    setNotes('');
  };

  return (
    <div className="glass-card">
      <div className="form-section-title">Log Symptom</div>
      <form onSubmit={handleSubmit} className="form-group">
        <select
          value={name}
          onChange={e => setName(e.target.value)}
          className="glass-input"
          aria-label="Symptom type"
        >
          {SYMPTOM_CATEGORIES.map(cat => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>

        {name === 'Other' && (
          <input
            type="text"
            placeholder="Describe symptom"
            value={customName}
            onChange={e => setCustomName(e.target.value)}
            className="glass-input"
            required
          />
        )}

        <div>
          <label className="text-muted text-sm" style={{ display: 'block', marginBottom: '8px' }}>Severity</label>
          <div className="severity-selector">
            {(['mild', 'moderate', 'severe'] as SymptomSeverity[]).map(level => (
              <button
                key={level}
                type="button"
                onClick={() => setSeverity(level)}
                className={`severity-btn ${severity === level ? `severity-btn--active ${SEVERITY_COLORS[level]}` : ''}`}
              >
                {level.charAt(0).toUpperCase() + level.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <textarea
          placeholder="Notes (optional)"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          className="glass-input"
          rows={2}
        />

        <button type="submit" className="btn-primary">Log Symptom</button>
      </form>
    </div>
  );
}

function formatDatetime(isoStr: string): string {
  return new Date(isoStr).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function SymptomsPage({ symptoms, onAddSymptom, onDeleteSymptom }: SymptomsPageProps) {
  return (
    <div className="page-grid">
      <div>
        <SymptomForm onSubmit={onAddSymptom} />
      </div>
      <div>
        {symptoms.length === 0 ? (
          <div className="glass-card">
            <EmptyState
              icon="🤒"
              title="No symptoms logged"
              description="Track your symptoms to identify patterns and share with your doctor."
            />
          </div>
        ) : (
          <div className="glass-card">
            <div className="form-section-title">Symptom Log ({symptoms.length})</div>
            <div className="list-container">
              {symptoms.map(s => (
                <div key={s.id} className="list-item">
                  <div>
                    <div className="list-item__title-row">
                      <strong>{s.name}</strong>
                      <span className={`severity-badge ${SEVERITY_COLORS[s.severity]}`}>
                        {s.severity}
                      </span>
                    </div>
                    <small className="text-muted">{formatDatetime(s.recordedAt)}</small>
                    {s.notes && (
                      <p className="text-muted text-sm" style={{ marginTop: '4px' }}>{s.notes}</p>
                    )}
                  </div>
                  <button onClick={() => onDeleteSymptom(s.id)} className="btn-danger">✕</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
