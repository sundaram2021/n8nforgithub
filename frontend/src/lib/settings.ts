import { serviceOrigin } from './origin';

export const backendOrigin = serviceOrigin(import.meta.env.VITE_BACKEND_URL);
export const supabaseOrigin = serviceOrigin(import.meta.env.VITE_SUPABASE_URL);
export const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
export const editorConfigured = Boolean(backendOrigin && supabaseOrigin && anonKey);
