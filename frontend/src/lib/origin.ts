// Never forward a PAT or a session to a path, redirect or insecure remote API.
export function serviceOrigin(value?: string) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.hostname.includes('*')) return '';
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return '';
    if (value !== url.origin && value !== url.origin + '/') return '';
    return url.origin;
  } catch {
    return '';
  }
}
