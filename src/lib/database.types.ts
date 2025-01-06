export interface Database {
  public: {
    Views: Record<never, never>;
    Functions: Record<never, never>;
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
          doctor_name: string;
          type: 'general' | 'cardiology' | 'dermatology' | 'dental';
          date: string;
          time: string;
          status: 'scheduled' | 'confirmed' | 'upcoming' | 'completed' | 'cancelled';
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          recurrence?: 'none' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
          doctor_name: string;
          type: 'general' | 'cardiology' | 'dermatology' | 'dental';
          date: string;
          time: string;
          status?: 'scheduled' | 'confirmed' | 'upcoming' | 'completed' | 'cancelled';
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          recurrence?: 'none' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
          doctor_name?: string;
          type?: 'general' | 'cardiology' | 'dermatology' | 'dental';
          date?: string;
          time?: string;
          status?: 'scheduled' | 'confirmed' | 'upcoming' | 'completed' | 'cancelled';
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
          created_at?: string;
          updated_at?: string;
        };
      };
    };
  };
}
