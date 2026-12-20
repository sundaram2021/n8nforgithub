import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { promisify } from 'node:util';
import { Pool } from 'pg';
import { createPostgresQueue } from '../src/postgres-queue.js';
import { previewApplication } from '../src/postgres-preview.js';
import { createBackend } from '../src/server.js';
import { hookSecret } from '../src/registration.js';

const connectionString = process.env.WORKFLOW_TEST_POSTGRES;
const pgTest = (name, fn) => test('PostgreSQL ' + name, {
  skip: !connectionString && 'Set WORKFLOW_TEST_POSTGRES to an empty disposable database',
  timeout: 30_000,
}, fn);
const done = { status: 'completed', detail: 'Done' };
const owner = 'test-owner';

// All processes connect to the same disposable PostgreSQL database. Keep each
// test's IDs unique and delete only the test's own records during teardown.
function fixture(t) {
  const rule = { id: randomUUID(), approval: 'revision-1' };
  const second = { ...rule, id: randomUUID() };
  const db = new Pool({ connectionString });
  const clients = [];
  function start(execute, opts = {}) {
    const client = createPostgresQueue({ connectionString, rules: [rule], execute, ...opts });
    clients.push(client);
    return client;
  }
  const delivery = number => ({
    delivery: 'id-' + number, digest: 'digest-' + number, userId: owner, event: 'issues',
    matches: [{ workflowId: rule.id, input: { number, body: 'private text' } }],
  });
  const query = async (sql, params = []) => (await db.query(sql, [rule.id, ...params])).rows;
  t.after(async () => {
    await Promise.all(clients.map(client => client.close()));
    try {
      await query(`DELETE FROM workflow_queue.comment_attempts WHERE run_id IN
        (SELECT id FROM workflow_queue.runs WHERE workflow_id IN ($1,$2))`, [second.id]);
      await query('DELETE FROM workflow_queue.runs WHERE workflow_id IN ($1,$2)', [second.id]);
    } finally {
      await db.end();
    }
  });
  return { rule, second, delivery, query, start };
}

test('reject invalid and insecure remote queue URLs without disclosing credentials', () => {
  for (const url of ['not-a-secret-url', 'postgresql://user:secret@example.test/db?sslmode=disable',
    'postgres://user:secret@localhost/db?host=remote', 'postgres://user:secret@localhost']) {
    assert.throws(() => createPostgresQueue({ connectionString: url, rules: [] }),
      e => /WORKFLOW_POSTGRES_URL/.test(e.message) && !e.message.includes('secret'));
  }
});

pgTest('serializes first boot, admits fan-out atomically and deduplicates on two hosts', async t => {
  const { start, rule, second, delivery } = fixture(t);
  const clients = [1,2].map(() => start(async () => done, { rules: [rule, second], maxPending: 2 }));
  await Promise.all(clients.map(q => q.ready()));
  const [a, b] = clients;
  const batch = delivery(1);
  batch.matches.push({ workflowId: second.id, input: { number: 1 } });
  const counts = await Promise.all([a.enqueue(batch), b.enqueue(batch)]);
  assert.deepEqual(counts.sort(), [0, 2]);
  assert.equal(await b.enqueue({ ...batch, delivery: 'changed' }), 0);
  assert.equal(await a.enqueue({ ...batch, digest: 'changed' }), 0);
  assert.equal(await b.tick(), true);
  await assert.rejects(a.enqueue({ ...batch, digest: 'another', delivery: 'another' }), /queue full/);
  assert.equal((await b.history(owner, rule.id)).length, 1);
  assert.equal((await a.history(owner, second.id)).length, 1);
  assert.equal(await a.tick(), true);
  assert.equal(await b.tick(), false);
});

pgTest('three independent Node workers atomically claim each run once', async t => {
  const { start, rule, delivery } = fixture(t);
  const producer = start();
  const numbers = Array.from({ length: 30 }, (_, i) => i + 1);
  await Promise.all(numbers.map(n => producer.enqueue(delivery(n))));
  const source = `
    import { createPostgresQueue } from '${new URL('../src/postgres-queue.js', import.meta.url).href}';
    const queue = createPostgresQueue({
      connectionString: process.env.WORKFLOW_TEST_POSTGRES, rules: [${JSON.stringify(rule)}],
      execute: async run => {
        await new Promise(resolve => setTimeout(resolve, 10));
        console.log(run.number);
        return { status: 'completed', detail: 'done' };
      }
    });
    while (await queue.tick()) {}
    await queue.close();
  `;
  const worker = () => promisify(execFile)(process.execPath, ['--input-type=module', '-e', source]);
  const results = await Promise.all([worker(), worker(), worker()]);
  const seen = results.flatMap(r => r.stdout.trim().split('\n').filter(Boolean).map(Number));
  assert.deepEqual(seen.sort((a,b) => a-b), numbers);
  const history = await producer.history(owner, rule.id);
  assert.equal(history.length, numbers.length);
  assert.ok(history.every(row => row.attempts === 1 && row.status === 'completed'));
  assert.deepEqual(await producer.history('someone-else', rule.id), []);
});

pgTest('fences stale owners and recovers a confirmed write without repeating it', async t => {
  const { start, rule, delivery, query } = fixture(t);
  for (const confirmed of [false, true]) {
    const entered = Promise.withResolvers();
    const release = Promise.withResolvers();
    const first = start(async (_, checkpoint) => {
      await checkpoint.assertLease();
      if (confirmed) await checkpoint.recordWrite();
      entered.resolve(checkpoint);
      await release.promise;
      return { status: 'failed', detail: 'stale' };
    });
    const other = start(async () => done);
    await first.enqueue(delivery(confirmed ? 2 : 1));
    const old = first.tick();
    try {
      const stale = await Promise.race([entered.promise, old.then(() => { throw Error('claim failed'); })]);
      assert.equal(await other.tick(), false);
      await query(`UPDATE workflow_queue.runs SET lease_until=now()-interval '1 second'
        WHERE workflow_id=$1 AND status='running'`);
      assert.equal(await other.tick(), !confirmed);
      await assert.rejects(stale.recordMatch(), /lease lost/);
      assert.equal(stale.signal.aborted, true);
    } finally {
      release.resolve();
    }
    assert.equal(await old, false);
    const [row] = await first.history(owner, rule.id);
    assert.equal(row.status, 'completed');
    assert.equal(row.attempts, confirmed ? 1 : 2);
    assert.equal(row.detail, confirmed ? 'GitHub confirmed the labels' : 'Done');
  }
});

pgTest('persists AI decisions and uncertain comment attempts, and serializes manual retries', async t => {
  const { start, rule, delivery, query } = fixture(t);
  const first = start(async (_, checkpoint) => {
    await checkpoint.pinGraph('graph');
    await checkpoint.recordMatch();
    await checkpoint.reserveComment(rule.id);
    return { status: 'failed', detail: 'Lost response', retryable: true, delay: 90_000 };
  });
  await first.enqueue(delivery(1));
  await first.tick();
  const [retrying] = await first.history(owner, rule.id);
  assert.equal(retrying.status, 'retrying');
  assert.equal(Date.parse(retrying.nextAttemptAt) - Date.parse(retrying.updatedAt), 90_000);
  await first.close();
  const seen = [];
  const other = start(async (run, checkpoint) => {
    seen.push([run.graph, run.matched, await checkpoint.reserveComment(rule.id)]);
    return { status: 'failed', detail: 'failed' };
  });
  assert.equal(await other.tick(), false);
  await query('UPDATE workflow_queue.runs SET next_attempt_at=now() WHERE workflow_id=$1');
  await other.tick();
  assert.deepEqual(seen, [['graph', true, false]]);
  const [failed] = await other.history(owner, rule.id);
  assert.equal(failed.canRetry, true);
  const newer = start(null, { rules: [{ ...rule, approval: 'new' }] });
  assert.equal(await newer.retry(owner, rule.id, failed.id), false);
  assert.equal(await other.retry('other', rule.id, failed.id), false);
  const retry = () => other.retry(owner, rule.id, failed.id);
  assert.deepEqual((await Promise.all([retry(), retry()])).sort(), [false, true]);
  await other.tick();
  assert.equal(await retry(), false);
  assert.equal((await query('SELECT input FROM workflow_queue.runs WHERE workflow_id=$1'))[0].input, null);
});

pgTest('expires sensitive input and removes old history', async t => {
  const { start, rule, delivery, query } = fixture(t);
  const first = start(async () => done);
  await first.enqueue(delivery(1));
  await query("UPDATE workflow_queue.runs SET created_at=now()-interval '25 hours' WHERE workflow_id=$1");
  assert.equal(await first.tick(), false);
  assert.equal((await first.history(owner, rule.id))[0].status, 'skipped');
  assert.equal((await query('SELECT input FROM workflow_queue.runs WHERE workflow_id=$1'))[0].input, null);
  await query("UPDATE workflow_queue.runs SET created_at=now()-interval '31 days' WHERE workflow_id=$1");
  await start().tick();
  assert.deepEqual(await first.history(owner, rule.id), []);
});

pgTest('two HTTP servers share scoped webhooks, run history, overload and retries without duplicate posts', async t => {
  const { rule, query } = fixture(t);
  const policy = { id: rule.id, ownerId: owner, repo: 'owner/project', repoId: 42,
    actors: [5], comment: 'Thank you.', commentAuthorId: 17, tokenEnv: 'REPLY_TOKEN' };
  const env = {
    NODE_ENV: 'production', EDITOR_ORIGINS: 'https://editor.example',
    WEBHOOK_SECRET: randomUUID(), REPLY_TOKEN: 'sensitive-token',
    WORKFLOW_POSTGRES_URL: connectionString, WORKFLOW_MAX_PENDING: '1',
    WORKFLOW_RULES: JSON.stringify([policy]),
  };
  const workflow = {
    id: rule.id, user_id: owner, repo_name: policy.repo, trigger_event: 'issues',
    is_editing: false, is_notification_stopped: false, elements: [
      { id: 'trigger', data: { type: 'trigger', templateId: 'issues-trigger' } },
      { id: 'reply', data: { type: 'action', templateId: 'add-issue-comment',
        config: { comment: policy.comment } } },
      { source: 'trigger', target: 'reply' },
    ],
  };
  const writes = [];
  async function listen() {
    const backend = createBackend({
      env, resolveUser: async token => token === owner ? owner : null,
      loadWorkflow: async () => workflow, request: async (url, options) => {
        if (url.endsWith('/user')) return Response.json({ id: 17 });
        if (options.method === 'GET') return Response.json([]);
        writes.push(JSON.parse(options.body).body);
        if (writes.length === 1) return new Response(null, { status: 422 });
        return Response.json({ id: 333, user: { id: 17 }, body: writes.at(-1) });
      },
    });
    t.after(() => backend.close());
    await backend.queue.ready();
    backend.server.listen(0, '127.0.0.1');
    await once(backend.server, 'listening');
    const base = 'http://127.0.0.1:' + backend.server.address().port;
    const api = (path = '', token = owner) => fetch(base + '/workflows/' + rule.id + '/runs' + path, {
      method: path ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token },
    });
    function send(delivery, title) {
      const body = JSON.stringify({
        action: 'opened', sender: { id: 5, type: 'User' },
        repository: { full_name: policy.repo, id: 42, private: false },
        issue: { number: 9, title, body: 'sensitive-issue', user: { id: 5, login: 'author' } },
      });
      const secret = hookSecret(env.WEBHOOK_SECRET, owner, 42);
      const signature = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
      return fetch(base + '/webhooks/' + owner + '/42', {
        method: 'POST', body, headers: { 'Content-Type': 'application/json',
          'X-Hub-Signature-256': signature, 'X-GitHub-Event': 'issues', 'X-GitHub-Delivery': delivery },
      });
    }
    return { api, send, tick: () => backend.queue.tick() };
  }

  const [a, b] = await Promise.all([listen(), listen()]);
  const requests = await Promise.all([a.send('one', 'first'), b.send('two', 'first')]);
  assert.deepEqual(requests.map(r => r.status).sort(), [200, 202]);
  assert.equal((await a.send('three', 'another')).status, 503);
  assert.equal((await b.api('', 'wrong')).status, 401);
  await b.tick();
  const { runs: [failed] } = await (await a.api()).json();
  assert.equal(failed.status, 'failed');
  assert.equal(failed.canRetry, true);
  const path = '/' + failed.id + '/retry';
  assert.equal((await a.api(path)).status, 202);
  assert.equal((await b.api(path)).status, 409);
  await b.tick();
  assert.equal((await a.send('three', 'another')).status, 202);
  await a.tick(); // Simulate stale provider reads, no second accepted POST is safe.
  assert.equal(writes.length, 2);
  assert.equal(writes[0], writes[1]);
  const result = await (await b.api()).json();
  assert.deepEqual(result.runs.map(run => run.status), ['retrying', 'completed']);
  assert.doesNotMatch(JSON.stringify(result), /sensitive/);
  const [confirmed] = await query('SELECT input FROM workflow_queue.runs WHERE workflow_id=$1 AND confirmed');
  assert.equal(confirmed.input, null);
});

pgTest('encrypted live preview crosses HTTP hosts, handles large events and reconnects after loss', async t => {
  const db = new Pool({ connectionString });
  const env = {
    NODE_ENV: 'production', EDITOR_ORIGINS: 'https://editor.example',
    WEBHOOK_SECRET: randomUUID(), WORKFLOW_POSTGRES_URL: connectionString,
    WORKFLOW_PG_PREVIEW: 'true',
  };
  const hosts = [];
  const marker = randomUUID();
  t.after(async () => {
    await Promise.all(hosts.map(host => host.close()));
    await db.end();
  });
  async function listen() {
    const backend = createBackend({ env, resolveUser: async token => token === 'good' ? owner : null });
    hosts.push(backend);
    await backend.queue.ready();
    backend.server.listen(0, '127.0.0.1');
    await once(backend.server, 'listening');
    return 'http://127.0.0.1:' + backend.server.address().port;
  }
  const a = await listen();
  const b = await listen();
  const handshake = b + '/socket.io/?EIO=4&transport=polling';
  const session = handshake + '&sid=' + JSON.parse((await (await fetch(handshake)).text()).slice(1)).sid;
  await fetch(session, { method: 'POST', body: '40' + JSON.stringify({ accessToken: 'good' }) });
  assert.match(await (await fetch(session)).text(), /^40/);
  const send = async (user, value) => {
    const body = JSON.stringify({ repository: { id: 42, full_name: 'org/project' }, value });
    const signature = createHmac('sha256', hookSecret(env.WEBHOOK_SECRET, user, 42)).update(body).digest('hex');
    const res = await fetch(a + '/webhooks/' + user + '/42', {
      method: 'POST', body, headers: { 'Content-Type': 'application/json',
        'X-Hub-Signature-256': 'sha256=' + signature, 'X-GitHub-Event': 'release' },
    });
    assert.equal(res.status, 200);
  };
  async function verify(value) {
    await send(owner, value);
    const reply = await (await fetch(session, { signal: AbortSignal.timeout(4000) })).text();
    const [event, payload] = JSON.parse(reply.slice(2));
    assert.equal(event, 'github_event_received');
    assert.equal(payload.payload.value, value);
  }
  await send('unrelated-user', 'private');
  await verify(marker.repeat(1000));
  const { rows } = await db.query('SELECT packet FROM workflow_queue.preview');
  assert.ok(rows.some(row => row.packet.length > 30_000));
  assert.ok(rows.every(row => !row.packet.includes(marker)));
  // Isolate only the test process's own listeners in this disposable database.
  const lost = await db.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
    WHERE application_name=$1 AND datname=current_database() AND usename=current_user`,
  [previewApplication]);
  assert.equal(lost.rowCount, 2);
  // A probe racing with the disconnect may fail once, then resubscribe.
  for (let i = 0; i < 5; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
    const checks = await Promise.allSettled(hosts.map(host => host.queue.ready()));
    if (checks.every(check => check.status === 'fulfilled')) break;
  }
  await Promise.all(hosts.map(host => host.queue.ready()));
  await verify('after reconnect');
});

pgTest('a checkpoint database error stops the current attempt and leaves lease recovery in charge', async t => {
  const { start, rule, delivery, query } = fixture(t);
  let signal;
  const first = start(async (_, checkpoint) => {
    signal = checkpoint.signal;
    await checkpoint.recordWrite(null); // force a database NOT NULL violation
    return done;
  });
  await first.enqueue(delivery(1));
  assert.equal(await first.tick(), false);
  assert.equal(signal.aborted, true);
  assert.equal((await first.history(owner, rule.id))[0].status, 'running');
  await query("UPDATE workflow_queue.runs SET lease_until=now()-interval '1 second' WHERE workflow_id=$1");
  const second = start(async () => done);
  assert.equal(await second.tick(), true);
  const [result] = await second.history(owner, rule.id);
  assert.equal(result.status, 'completed');
  assert.equal(result.attempts, 2);
});
