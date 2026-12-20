import { createClient } from '@supabase/supabase-js';

export function supabaseServices(url, key) {
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, options = {}) => {
        const timeout = AbortSignal.timeout(5000);
        const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
        return fetch(input, { ...options, signal, redirect: 'error' });
      },
    },
  });

  async function loadWorkflow(id, signal) {
    const { data, error } = await supabase.from('workflows')
      .select('id, name, user_id, repo_name, trigger_event, is_editing, is_notification_stopped, elements')
      .eq('id', id).abortSignal(signal).single();
    if (error) throw error;
    return data;
  }

  async function resolveUser(token) {
    if (typeof token !== 'string' || !token || token.length > 8192) return null;
    const { data, error } = await supabase.auth.getUser(token);
    if (error && (!error.status || error.status >= 500)) throw new Error('Could not verify session');
    return error ? null : data.user?.id ?? null;
  }

  async function checkStorage() {
    const { error } = await supabase.from('workflows').select('id').limit(0);
    if (error) throw new Error('Workflow storage unavailable');
  }
  return { loadWorkflow, resolveUser, checkStorage };
}
