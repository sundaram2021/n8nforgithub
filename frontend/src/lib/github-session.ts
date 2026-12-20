// Keep GitHub credentials outside React, query keys, Redux and browser storage.
let identity: string | undefined;
let token: string | undefined;
let revision = 0;
const listeners = new Set<() => void>();

function notify() {
  revision++;
  listeners.forEach(listener => listener());
}

export function subscribeAccess(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setIdentity(id?: string) {
  if (id !== identity) {
    identity = id;
    disconnectGitHub();
  }
}

export function connectGitHub(id: string, value: string) {
  if (!id || id !== identity || !/^[A-Za-z0-9_-]{1,512}$/.test(value)) return false;
  token = value;
  notify();
  return true;
}

export function disconnectGitHub() {
  token = undefined;
  notify();
}

export function accessRevision(id?: string) {
  return id === identity && token ? revision : 0;
}

export function githubToken(id?: string) {
  if (!id || !token || id !== identity) throw new Error('Reconnect GitHub in this tab.');
  return token;
}

// Supabase OAuth can include extra provider credentials in addition to the
// application session. Never retain them in the session storage adapter.
export function withoutProviderTokens(value: string) {
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object' &&
        ('provider_token' in parsed || 'provider_refresh_token' in parsed)) {
      delete parsed.provider_token;
      delete parsed.provider_refresh_token;
      return JSON.stringify(parsed);
    }
  } catch {
    // PKCE verifier and non-JSON storage values pass through unchanged.
  }
  return value;
}
