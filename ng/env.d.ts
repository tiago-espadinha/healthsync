// The settings src/lib/supabase.ts reads; `define` in the Angular build fills them in.
interface ImportMeta {
  readonly env: {
    readonly VITE_SUPABASE_URL?: string;
    readonly VITE_SUPABASE_ANON_KEY?: string;
  };
}
