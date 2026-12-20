export function serviceOrigin(value, name, production) {
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error(`Set a valid ${name} origin`); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  const secure = parsed.protocol === 'https:' || (!production && local && parsed.protocol === 'http:');
  if (!secure || parsed.hostname.includes('*') ||
      (value !== parsed.origin && value !== parsed.origin + '/')) {
    throw new Error(`${name} requires an exact HTTPS origin (loopback HTTP in development)`);
  }
  return parsed.origin;
}

export function originPolicy(env) {
  const production = env.NODE_ENV === 'production';
  const values = (env.EDITOR_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
  if (!values.length && production) throw new Error('Set EDITOR_ORIGINS to the editor HTTPS origin');
  const allowed = new Set(values.map(value => serviceOrigin(value, 'EDITOR_ORIGINS', production)));
  return origin => {
    if (origin === undefined) return true; // GitHub and non-browser clients still require signatures or auth.
    if (allowed.size) return allowed.has(origin);
    try {
      const url = new URL(origin);
      return origin === url.origin && ['http:', 'https:'].includes(url.protocol) &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    } catch {
      return false;
    }
  };
}

export function serverSettings(env) {
  const production = env.NODE_ENV === 'production';
  const port = Number(env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  if (!env.SUPABASE_KEY?.trim()) throw new Error('Set SUPABASE_KEY');
  if (!env.WEBHOOK_SECRET?.trim() || (production && env.WEBHOOK_SECRET.trim().length < 32)) {
    throw new Error('Set a random WEBHOOK_SECRET with at least 32 characters in production');
  }
  const supabaseUrl = serviceOrigin(env.SUPABASE_URL, 'SUPABASE_URL', production);
  const backendUrl = (production || env.BACKEND_URL)
    ? serviceOrigin(env.BACKEND_URL, 'BACKEND_URL', production) : undefined;
  originPolicy(env);
  return {
    port, host: env.HOST || (production ? '0.0.0.0' : '127.0.0.1'),
    supabaseUrl, backendUrl,
  };
}
