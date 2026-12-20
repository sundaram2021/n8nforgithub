import { createClient } from '@supabase/supabase-js';
import { anonKey, supabaseOrigin } from './settings';
import { setIdentity, withoutProviderTokens } from './github-session';

export const supabase = createClient(supabaseOrigin, anonKey, {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    storage: {
      getItem(key) {
        const value = localStorage.getItem(key);
        if (!value) return value;
        const clean = withoutProviderTokens(value);
        if (clean !== value) localStorage.setItem(key, clean);
        return clean;
      },
      setItem(key, value) { localStorage.setItem(key, withoutProviderTokens(value)); },
      removeItem(key) { localStorage.removeItem(key); },
    },
  },
});

const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => {
  setIdentity(session?.user.id);
});
window.addEventListener('pagehide', clearAccess);
function clearAccess() { setIdentity(); }
window.addEventListener('pageshow', restoreIdentity);
function restoreIdentity(event: PageTransitionEvent) {
  if (event.persisted) void supabase.auth.getSession().then(({ data }) => setIdentity(data.session?.user.id));
}
if (import.meta.hot) import.meta.hot.dispose(() => {
  subscription.unsubscribe();
  window.removeEventListener('pagehide', clearAccess);
  window.removeEventListener('pageshow', restoreIdentity);
});
