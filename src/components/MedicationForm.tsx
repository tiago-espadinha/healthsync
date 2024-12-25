import { useState } from 'react';

interface MedicationFormProps {
  onSubmit: (name: string, time: string, dosage?: string) => void;
}

export function MedicationForm({ onSubmit }: MedicationFormProps) {
  const [name, setName] = useState('');
  const [time, setTime] = useState('');
  const [dosage, setDosage] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !time) return;
    onSubmit(name.trim(), time, dosage.trim() || undefined);
    setName('');
    setTime('');
    setDosage('');
  };

  return (
    <div className="glass-card">
      <div className="form-section-title">Add Medication</div>
      <form onSubmit={handleSubmit} className="form-group">
        <input
          type="text"
          placeholder="Medication Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="glass-input"
          required
        />
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="glass-input"
          required
        />
        <input
          type="text"
          placeholder="Dosage (optional)"
          value={dosage}
          onChange={(e) => setDosage(e.target.value)}
          className="glass-input"
        />
        <button type="submit" className="btn-primary">
          Add Medication
        </button>
      </form>
    </div>
  );
}
