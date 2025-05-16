import type { DateChange, DateChanges } from '../types';

/** Columns every table fills in by itself, and those that may be left out. */
type Table<
  Row extends { created_at: string; updated_at: string },
  Optional extends keyof Row = never,
  Relationships extends unknown[] = [],
> = {
  Row: Row;
  Insert: Omit<Row, Optional | 'created_at' | 'updated_at'> & Partial<Pick<Row, Optional | 'created_at' | 'updated_at'>>;
  Update: Partial<Row>;
  Relationships: Relationships;
};

type RoutineMetric = 'weight' | 'blood_pressure' | 'sleep' | 'heart_rate';

export interface Database {
  public: {
    Views: Record<never, never>;
    Functions: {
      delete_account: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      set_dose_taken: {
        Args: { medication: string; dose_day: string; taken: boolean; old_day?: string };
        Returns: Database['public']['Tables']['medications']['Row'];
      };
      change_appointment_date: {
        Args: { appointment: string; day: string; change?: DateChange };
        Returns: Database['public']['Tables']['appointments']['Row'];
      };
      edit_medication: {
        Args: {
          medication: string;
          changes: Partial<
            Pick<
              Database['public']['Tables']['medications']['Row'],
              'name' | 'time' | 'dosage' | 'pill_count' | 'full_count'
            >
          >;
          old_day?: string;
        };
        Returns: Database['public']['Tables']['medications']['Row'];
      };
    };
    Tables: {
      health_records: {
        Relationships: [];
        Row: {
          id: string;
          user_id: string;
          type: 'weight' | 'blood_pressure' | 'sleep' | 'heart_rate' | 'steps';
          value: number;
          unit: string;
          secondary_value: number | null;
          notes: string | null;
          recorded_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type: 'weight' | 'blood_pressure' | 'sleep' | 'heart_rate' | 'steps';
          value: number;
          unit: string;
          secondary_value?: number | null;
          notes?: string | null;
          recorded_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          type?: 'weight' | 'blood_pressure' | 'sleep' | 'heart_rate' | 'steps';
          value?: number;
          unit?: string;
          secondary_value?: number | null;
          notes?: string | null;
          recorded_at?: string;
          created_at?: string;
          updated_at?: string;
        };
      };
      appointments: {
        Relationships: [];
        Row: {
          id: string;
          user_id: string;
          recurrence: 'none' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
          title: string | null;
          notes: string | null;
          doctor_name: string;
          type: 'general' | 'cardiology' | 'dermatology' | 'dental';
          date: string;
          time: string;
          status: 'scheduled' | 'confirmed' | 'upcoming' | 'completed' | 'cancelled';
          exceptions: DateChanges;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          recurrence?: 'none' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
          title?: string | null;
          notes?: string | null;
          doctor_name: string;
          type: 'general' | 'cardiology' | 'dermatology' | 'dental';
          date: string;
          time: string;
          status?: 'scheduled' | 'confirmed' | 'upcoming' | 'completed' | 'cancelled';
          exceptions?: DateChanges;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          recurrence?: 'none' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
          title?: string | null;
          notes?: string | null;
          doctor_name?: string;
          type?: 'general' | 'cardiology' | 'dermatology' | 'dental';
          date?: string;
          time?: string;
          status?: 'scheduled' | 'confirmed' | 'upcoming' | 'completed' | 'cancelled';
          exceptions?: DateChanges;
          created_at?: string;
          updated_at?: string;
        };
      };
      medications: {
        Relationships: [];
        Row: {
          id: string;
          user_id: string;
          name: string;
          time: string;
          dosage: string | null;
          taken_today: boolean;
          pill_count: number | null;
          full_count: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          time: string;
          dosage?: string | null;
          taken_today?: boolean;
          pill_count?: number | null;
          full_count?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          time?: string;
          dosage?: string | null;
          taken_today?: boolean;
          pill_count?: number | null;
          full_count?: number | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      dose_days: Table<
        {
          id: string;
          user_id: string;
          medication_id: string;
          day: string;
          pill: boolean;
          created_at: string;
          updated_at: string;
        },
        'id' | 'pill'
      >;
      symptoms: Table<
        {
          id: string;
          user_id: string;
          name: string;
          severity: 'mild' | 'moderate' | 'severe';
          notes: string | null;
          recorded_at: string;
          created_at: string;
          updated_at: string;
        },
        'id' | 'notes' | 'recorded_at'
      >;
      doctor_contacts: Table<
        {
          id: string;
          user_id: string;
          name: string;
          specialty: string;
          phone: string;
          email: string | null;
          address: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        },
        'id' | 'email' | 'address' | 'notes'
      >;
      routines: Table<
        {
          id: string;
          user_id: string;
          metric: RoutineMetric;
          repeat: 'daily' | 'weekdays' | 'weekly';
          weekday: number | null;
          time: string;
          scheduled_from: string | null;
          created_at: string;
          updated_at: string;
        },
        'id' | 'weekday' | 'scheduled_from'
      >;
      targets: Table<
        {
          user_id: string;
          metric: RoutineMetric;
          min: number | null;
          max: number | null;
          secondary_max: number | null;
          created_at: string;
          updated_at: string;
        },
        'min' | 'max' | 'secondary_max'
      >;
      emergency_card: Table<
        {
          user_id: string;
          conditions: string | null;
          allergies: string | null;
          blood_type: string | null;
          call_name: string | null;
          call_phone: string | null;
          created_at: string;
          updated_at: string;
        },
        'conditions' | 'allergies' | 'blood_type' | 'call_name' | 'call_phone'
      >;
      checkups: Table<
        {
          id: string;
          user_id: string;
          name: string;
          every_months: number;
          last_done: string | null;
          appointment_id: string | null;
          created_at: string;
          updated_at: string;
        },
        'id' | 'last_done' | 'appointment_id'
      >;
      visits: Table<
        {
          id: string;
          user_id: string;
          appointment_id: string;
          day: string;
          said: string | null;
          medication_changes: string | null;
          follow_up_id: string | null;
          created_at: string;
          updated_at: string;
        },
        'id' | 'said' | 'medication_changes' | 'follow_up_id'
      >;
      visit_questions: Table<
        {
          id: string;
          user_id: string;
          visit_id: string;
          text: string;
          created_at: string;
          updated_at: string;
        },
        'id',
        [
          {
            foreignKeyName: 'visit_questions_visit_id_user_id_fkey';
            columns: ['visit_id', 'user_id'];
            isOneToOne: false;
            referencedRelation: 'visits';
            referencedColumns: ['id', 'user_id'];
          },
        ]
      >;
    };
  };
}
