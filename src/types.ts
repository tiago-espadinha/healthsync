export type MetricType = 'weight' | 'blood_pressure' | 'sleep' | 'heart_rate' | 'steps';

export type RecurrencePattern = 'none' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export type SymptomSeverity = 'mild' | 'moderate' | 'severe';

export interface HealthRecord {
  id: string;
  type: MetricType;
  value: number;
  unit: string;
  secondaryValue?: number;
  recordedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Appointment {
  id: string;
  doctorName: string;
  type: 'general' | 'cardiology' | 'dermatology' | 'dental';
  date: string;
  time: string;
  status: 'scheduled' | 'confirmed' | 'upcoming' | 'completed' | 'cancelled';
  recurrence: RecurrencePattern;
  createdAt: string;
  updatedAt: string;
}

export interface Medication {
  id: string;
  name: string;
  time: string;
  dosage?: string;
  /** Whether the dose of the day of `updatedAt` was taken. */
  takenToday: boolean;
  /** Only for guests, like `pillCount`: the server has no columns for them. */
  takenDays?: TakenDay[];
  pillCount?: number;
  /** The count when it was last refilled, or first given. */
  fullCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TakenDay {
  /** The local day the dose was due, as `YYYY-MM-DD`. */
  day: string;
  /** Whether it was taken off `pillCount`. */
  pill: boolean;
}

export interface DoctorContact {
  id: string;
  name: string;
  specialty: string;
  phone: string;
  email?: string;
  address?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

/** What someone helping in a hurry needs to know. Kept in this browser only, like symptoms. */
export interface EmergencyCard {
  /** There is one card per person. */
  id: 'card';
  conditions?: string;
  allergies?: string;
  bloodType?: string;
  callName?: string;
  callPhone?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SymptomEntry {
  id: string;
  name: string;
  severity: SymptomSeverity;
  notes?: string;
  recordedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** A checkup that comes round. Kept in this browser only, like symptoms. */
export interface Checkup {
  id: string;
  name: string;
  everyMonths: number;
  /** The day it was last done, as `YYYY-MM-DD`. */
  lastDone?: string;
  /** The appointment booked for the next one. */
  appointmentId?: string;
  createdAt: string;
  updatedAt: string;
}

/** What belongs to one visit. Kept in this browser only, like symptoms. */
export interface VisitNotes {
  id: string;
  appointmentId: string;
  /** Tells the dates of a repeating appointment apart, as `YYYY-MM-DD`. */
  day: string;
  questions: VisitQuestion[];
  /** What the doctor said. */
  said?: string;
  medicationChanges?: string;
  /** The id of the appointment booked as the follow-up. */
  followUpId?: string;
  createdAt: string;
  updatedAt: string;
}

export type RoutineMetric = Exclude<MetricType, 'steps'>;

export type RoutineRepeat = 'daily' | 'weekdays' | 'weekly';

/** A reading to log regularly. Kept in this browser only, like symptoms. */
export interface Routine {
  id: string;
  metric: RoutineMetric;
  repeat: RoutineRepeat;
  /** For a weekly routine: 0 is Monday. */
  weekday?: number;
  /** Orders the routines of a day; a reading at any time of it counts. */
  time: string;
  /** The local day the metric or the days last changed. */
  scheduledFrom?: string;
  createdAt: string;
  updatedAt: string;
}

/** What the person aims for, one per metric. Kept in this browser only, like symptoms. */
export interface Target {
  id: RoutineMetric;
  /** Lowest value inside the target: weight, heart rate and hours of sleep. */
  min?: number;
  /** Highest value inside the target for weight and heart rate; blood pressure stays below it. */
  max?: number;
  /** The diastolic value blood pressure stays below. */
  secondaryMax?: number;
  createdAt: string;
  updatedAt: string;
}

export interface VisitQuestion {
  id: string;
  text: string;
}

export type Page = 'dashboard' | 'metrics' | 'appointments' | 'medication' | 'doctors' | 'symptoms' | 'insights';

export const METRIC_CONFIG: Record<MetricType, { label: string; unit: string; icon: string }> = {
  weight: { label: 'Weight', unit: 'kg', icon: '⚖️' },
  blood_pressure: { label: 'Blood Pressure', unit: 'mmHg', icon: '🫀' },
  sleep: { label: 'Sleep', unit: 'hours', icon: '😴' },
  heart_rate: { label: 'Heart Rate', unit: 'BPM', icon: '❤️' },
  steps: { label: 'Steps', unit: 'steps', icon: '🚶' },
};

export const APPOINTMENT_TYPES = ['general', 'cardiology', 'dermatology', 'dental'] as const;

export const SYMPTOM_CATEGORIES = [
  'Headache', 'Fatigue', 'Nausea', 'Dizziness', 'Pain',
  'Fever', 'Cough', 'Shortness of breath', 'Insomnia', 'Anxiety', 'Other',
] as const;
