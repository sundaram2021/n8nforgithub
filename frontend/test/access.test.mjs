import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accessRevision, connectGitHub, disconnectGitHub, githubToken, setIdentity,
  subscribeAccess, withoutProviderTokens,
} from '../src/lib/github-session.ts';
import { serviceOrigin } from '../src/lib/origin.ts';

test('tab-only token follows the signed-in owner and disappears on disconnect or account switch', () => {
  assert.equal(connectGitHub('alice', 'fixture'), false);
  setIdentity('alice');
  const observed = [];
  const unsub = subscribeAccess(() => observed.push(accessRevision('alice')));
  assert.equal(connectGitHub('bob', 'forbidden'), false);
  assert.equal(connectGitHub('alice', 'a b'), false);
  assert.equal(connectGitHub('alice', 'first'), true);
  assert.equal(githubToken('alice'), 'first');
  assert.throws(() => githubToken('bob'));
  const initial = accessRevision('alice');
  setIdentity('alice'); // token refresh
  assert.equal(accessRevision('alice'), initial);
  connectGitHub('alice', 'second');
  assert.ok(accessRevision('alice') > initial);
  disconnectGitHub();
  assert.throws(() => githubToken('alice'));
  connectGitHub('alice', 'third');
  setIdentity('bob');
  assert.throws(() => githubToken('alice'));
  assert.throws(() => githubToken('bob'));
  assert.equal(observed.at(-1), 0);
  assert.equal(observed.length, 5);
  unsub();
  setIdentity();
});

test('Supabase storage drops provider credentials and preserves the application session', () => {
  const session = { access_token: 'app', refresh_token: 'app-refresh', user: { id: 'alice' } };
  const value = JSON.stringify({ ...session, provider_token: 'github', provider_refresh_token: 'github-refresh' });
  assert.deepEqual(JSON.parse(withoutProviderTokens(value)), session);
  assert.equal(withoutProviderTokens('verifier'), 'verifier');
});

test('service settings require HTTPS or an exact loopback HTTP origin', () => {
  assert.equal(serviceOrigin('https://api.test/'), 'https://api.test');
  assert.equal(serviceOrigin('http://127.0.0.1:5000'), 'http://127.0.0.1:5000');
  for (const value of [undefined, '', '//host', 'http://api.test', 'http://localhost.attacker.test',
    'https://user:secret@example.test', 'https://api.test/path', 'https://api.test?secret', 'javascript:alert(1)']) {
    assert.equal(serviceOrigin(value), '');
  }
});
