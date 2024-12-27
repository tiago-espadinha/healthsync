import { useState } from 'react';
import { DoctorContact } from '../types';
import { EmptyState } from '../components/EmptyState';

interface DoctorsPageProps {
  contacts: DoctorContact[];
  onAddContact: (data: Omit<DoctorContact, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onDeleteContact: (id: string) => void;
}

function DoctorForm({ onSubmit }: { onSubmit: (data: Omit<DoctorContact, 'id' | 'createdAt' | 'updatedAt'>) => void }) {
  const [name, setName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !specialty.trim() || !phone.trim()) return;
    onSubmit({
      name: name.trim(),
      specialty: specialty.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      address: address.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    setName('');
    setSpecialty('');
    setPhone('');
    setEmail('');
    setAddress('');
    setNotes('');
  };

  return (
    <div className="glass-card">
      <div className="form-section-title">Add Doctor</div>
      <form onSubmit={handleSubmit} className="form-group">
        <input
          type="text"
          placeholder="Doctor Name *"
          value={name}
          onChange={e => setName(e.target.value)}
          className="glass-input"
          required
        />
        <input
          type="text"
          placeholder="Specialty *"
          value={specialty}
          onChange={e => setSpecialty(e.target.value)}
          className="glass-input"
          required
        />
        <input
          type="tel"
          placeholder="Phone *"
          value={phone}
          onChange={e => setPhone(e.target.value)}
          className="glass-input"
          required
        />
        <input
          type="email"
          placeholder="Email (optional)"
          value={email}
          onChange={e => setEmail(e.target.value)}
          className="glass-input"
        />
        <input
          type="text"
          placeholder="Address (optional)"
          value={address}
          onChange={e => setAddress(e.target.value)}
          className="glass-input"
        />
        <textarea
          placeholder="Notes (optional)"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          className="glass-input"
          rows={2}
        />
        <button type="submit" className="btn-primary">Add Contact</button>
      </form>
    </div>
  );
}

function DoctorCard({ contact, onDelete }: { contact: DoctorContact; onDelete: (id: string) => void }) {
  return (
    <div className="glass-card doctor-card">
      <div className="flex-between">
        <div>
          <div className="doctor-card__name">🩺 {contact.name}</div>
          <div className="doctor-card__specialty">{contact.specialty}</div>
        </div>
        <button onClick={() => onDelete(contact.id)} className="btn-danger">✕</button>
      </div>
      <div className="doctor-card__details">
        <div className="doctor-card__detail">
          <span className="text-muted">📞</span>
          <a href={`tel:${contact.phone}`} className="doctor-card__link">{contact.phone}</a>
        </div>
        {contact.email && (
          <div className="doctor-card__detail">
            <span className="text-muted">✉️</span>
            <a href={`mailto:${contact.email}`} className="doctor-card__link">{contact.email}</a>
          </div>
        )}
        {contact.address && (
          <div className="doctor-card__detail">
            <span className="text-muted">📍</span>
            <span>{contact.address}</span>
          </div>
        )}
        {contact.notes && (
          <div className="doctor-card__detail">
            <span className="text-muted">📝</span>
            <span className="text-muted">{contact.notes}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function DoctorsPage({ contacts, onAddContact, onDeleteContact }: DoctorsPageProps) {
  return (
    <div className="page-grid">
      <div>
        <DoctorForm onSubmit={onAddContact} />
      </div>
      <div>
        {contacts.length === 0 ? (
          <div className="glass-card">
            <EmptyState
              icon="🩺"
              title="No doctors saved"
              description="Add your healthcare providers to keep their contact information handy."
            />
          </div>
        ) : (
          <div className="doctors-list">
            <div className="form-section-title">
              Your Doctors ({contacts.length})
            </div>
            {contacts.map(c => (
              <DoctorCard key={c.id} contact={c} onDelete={onDeleteContact} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
