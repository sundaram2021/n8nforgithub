import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { serverSettings, originPolicy } from '../src/settings.js';
import { createBackend } from '../src/server.js';
import { webhookRegistrar, hookSecret } from '../src/registration.js';

const editor = 'https://editor.example.test';
const env = {
  NODE_ENV: 'production', EDITOR_ORIGINS: editor,
  BACKEND_URL: 'https://api.example.test', SUPABASE_URL: 'https://db.example.test',
  SUPABASE_KEY: 'server-only-test', WEBHOOK_SECRET: 'temporary-fixture-for-local-test-only',
};

test('production configuration requires exact trusted origins and server secrets', () => {
  assert.equal(serverSettings(env).port, 5000);
  for (const bad of [
    { EDITOR_ORIGINS: '*' }, { EDITOR_ORIGINS: 'https://*.example.test' }, { EDITOR_ORIGINS: '' },
    { BACKEND_URL: 'https://example.test/prefix' }, { SUPABASE_URL: 'http://localhost:5678' },
    { SUPABASE_KEY: '' }, { PORT: 'Infinity' }, { WEBHOOK_SECRET: 'weak' },
  ]) assert.throws(() => serverSettings({ ...env, ...bad }));
  assert.equal(originPolicy({})('http://localhost:8080'), true);
  assert.equal(originPolicy({})('https://untrusted.example'), false);
});

async function fixture(t, options = {}) {
  const instance = createBackend({
    env,
    registerWebhook: async () => ({ id: 9, config: { secret: 'secret' } }),
    resolveUser: async token => token === 'fixture' ? 'alice' : null,
    ...options,
  });
  instance.server.listen(0, '127.0.0.1');
  await once(instance.server, 'listening');
  t.after(() => instance.close());
  return (path, options) => fetch('http://127.0.0.1:' + instance.server.address().port + path, options);
}

test('production API rejects foreign origins and credentials, and exposes only a hook ID', async t => {
  const request = await fixture(t);
  const input = { userId: 'alice', owner: 'org', repo: 'example', token: 'scoped' };
  const send = (data, origin = editor, token = 'fixture') => request('/register-webhook', {
    method: 'POST', body: JSON.stringify(data),
    headers: { origin, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
  });
  assert.equal((await send(input, 'https://untrusted.example')).status, 403);
  assert.equal((await send(input, editor, 'invalid')).status, 401);
  assert.equal((await send({ ...input, userId: 'bob' })).status, 403);
  assert.equal((await send({ ...input, repo: '..' })).status, 400);
  assert.equal((await send({ ...input, token: ['invalid'] })).status, 400);
  const ok = await send(input);
  assert.equal(ok.headers.get('access-control-allow-origin'), editor);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await ok.json(), { message: 'Webhook registered successfully', id: 9 });
  const remote = await request('/socket.io/?EIO=4&transport=polling', { headers: { origin: 'https://untrusted.example' } });
  assert.equal(remote.status, 403);
});

test('a hook signature is scoped to its user and stable repository ID', async t => {
  const request = await fixture(t);
  const send = (path, id, secret = hookSecret(env.WEBHOOK_SECRET, 'alice', 42)) => {
    const body = JSON.stringify({ repository: { id, full_name: 'org/example' } });
    return request('/webhooks/' + path, {
      method: 'POST', body, headers: {
        'content-type': 'application/json', 'x-github-event': 'ping',
        'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
      },
    });
  };
  assert.equal((await send('alice/42', 42)).status, 200);
  assert.equal((await send('bob/42', 42)).status, 401);
  assert.equal((await send('alice/43', 42)).status, 401);
  assert.equal((await send('alice/42', 43)).status, 403);
  assert.equal((await send('alice/42', 42, env.WEBHOOK_SECRET)).status, 401);
  assert.equal((await send('alice', 42, env.WEBHOOK_SECRET)).status, 404);
});

test('registration creates a scoped callback and updates only its own existing hook', async () => {
  const calls = [];
  const hooks = [{ id: 2, config: { url: env.BACKEND_URL + '/webhooks/bob/42' } }];
  const register = webhookRegistrar({
    backendUrl: env.BACKEND_URL, secret: env.WEBHOOK_SECRET,
    request: async (url, options) => {
      assert.equal(options.redirect, 'error');
      assert.match(url, /^https:\/\/api\.github\.com\/repos\/org\/example/);
      if (options.method === 'GET') return Response.json(url.endsWith('/example')
        ? { id: 42, full_name: 'org/example' } : hooks);
      const data = JSON.parse(options.body);
      assert.equal(data.config.secret, hookSecret(env.WEBHOOK_SECRET, 'alice', 42));
      assert.equal(data.config.url, env.BACKEND_URL + '/webhooks/alice/42');
      calls.push([options.method, new URL(url).pathname]);
      hooks.push({ id: 9, config: data.config });
      return Response.json(hooks.at(-1));
    },
  });
  const run = () => register('alice', 'org', 'example', 'scoped');
  assert.deepEqual(await run(), { id: 9 });
  assert.deepEqual(await run(), { id: 9 });
  hooks[1].config.url = env.BACKEND_URL + '/webhooks/alice';
  assert.deepEqual(await run(), { id: 9 });
  assert.deepEqual(calls, [
    ['POST', '/repos/org/example/hooks'],
    ['PATCH', '/repos/org/example/hooks/9'],
    ['PATCH', '/repos/org/example/hooks/9'],
  ]);
});

test('readiness distinguishes a storage failure without exposing diagnostics', async t => {
  const ready = await fixture(t);
  assert.equal((await ready('/readyz')).status, 200);
  const failed = await fixture(t, { checkStorage: async () => { throw new Error('secret details'); } });
  assert.equal((await failed('/healthz')).status, 200);
  const response = await failed('/readyz');
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'unavailable' });
});
