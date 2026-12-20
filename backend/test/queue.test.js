import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { promisify } from 'node:util';
import { createQueue } from '../src/queue.js';

const config = { id: 'workflow', approval: 'revision' };
const done = { status: 'completed', detail: 'Done' };
const entry = (number = 1) => ({
  delivery: `delivery-${number}`, digest: `digest-${number}`, userId: 'owner', event: 'issues',
  matches: [{ workflowId: config.id, input: { number } }],
});

function fixture(t) {
  const dir = mkdtempSync(join(process.cwd(), '.test-queue-'));
  const path = join(dir, 'jobs.sqlite');
  const clients = [];
  let time = Date.now();
  t.after(async () => {
    await Promise.all(clients.map(client => client.close()));
    rmSync(dir, { recursive: true, force: true });
  });
  const start = (execute, opts) => {
    const client = createQueue({ path, config, now: () => time, execute, ...opts });
    clients.push(client);
    return client;
  };
  return { path, start, advance: ms => { time += ms; } };
}

test('same-host worker processes share one SQLite queue without claiming a run twice', async t => {
  const { path, start } = fixture(t);
  const producer = start();
  for (let i = 1; i <= 24; i++) producer.enqueue(entry(i));
  const moduleURL = new URL('../src/queue.js', import.meta.url).href;
  const source = `
    import { createQueue } from '${moduleURL}';
    const queue = createQueue({
      path: process.argv[1], config: ${JSON.stringify(config)},
      execute: async run => {
        await new Promise(resolve => setTimeout(resolve, 10));
        console.log(run.number);
        return { status: 'completed', detail: 'done' };
      }
    });
    while (await queue.tick()) {}
    await queue.close();
  `;
  const worker = () => promisify(execFile)(process.execPath, ['--input-type=module', '-e', source, path]);
  const results = await Promise.all([worker(), worker(), worker()]);
  const numbers = results.flatMap(r => r.stdout.trim().split('\n').filter(Boolean).map(Number));
  assert.deepEqual(numbers.sort((a,b) => a-b), Array.from({ length: 24 }, (_, i) => i + 1));
  assert.ok(producer.history('owner', config.id).every(run => run.attempts === 1 && run.status === 'completed'));
});

test('fresh workers leave active leases alone and stale owners cannot checkpoint or finish', async t => {
  const { start, advance } = fixture(t);
  const release = Promise.withResolvers();
  let stale;
  const first = start(async (run, checkpoint) => {
    stale = checkpoint;
    await release.promise;
    return { status: 'failed', detail: 'stale' };
  });
  first.enqueue(entry());
  const old = first.tick();
  const other = start(async () => done);
  try {
    advance(44_000);
    assert.equal(await other.tick(), false);
    stale.assertLease();
    advance(40_000);
    assert.equal(await other.tick(), false);
    advance(5001);
    assert.equal(await other.tick(), true);
    assert.throws(() => stale.recordMatch());
    assert.throws(() => stale.recordWrite());
    assert.equal(stale.signal.aborted, true);
  } finally {
    release.resolve();
  }
  assert.equal(await old, false);
  const [row] = other.history('owner', config.id);
  assert.equal(row.status, 'completed');
  assert.equal(row.attempts, 2);
});

test('a GitHub confirmation survives interruption before final status publication', async t => {
  const { start, advance } = fixture(t);
  const release = Promise.withResolvers();
  const first = start(async (run, checkpoint) => {
    checkpoint.recordWrite();
    await release.promise;
    return done;
  });
  first.enqueue(entry());
  const old = first.tick();
  let repeated = false;
  const other = start(async () => { repeated = true; return done; });
  try {
    advance(46_000);
    assert.equal(await other.tick(), false);
    assert.equal(repeated, false);
    assert.equal(other.history('owner', config.id)[0].status, 'completed');
  } finally {
    release.resolve();
  }
  assert.equal(await old, false);
});

test('a process can run independent jobs in parallel and respects its concurrency cap', async t => {
  const { start } = fixture(t);
  const release = Promise.withResolvers();
  let active = 0;
  const q = start(async () => { active++; await release.promise; return done; }, { concurrency: 2 });
  for (let i = 1; i <= 3; i++) q.enqueue(entry(i));
  const jobs = [q.tick(), q.tick()];
  try {
    assert.equal(active, 2);
    assert.equal(await q.tick(), false);
  } finally {
    release.resolve();
  }
  assert.deepEqual(await Promise.all(jobs), [true, true]);
  assert.equal(await q.tick(), true);
});

test('fan-out errors roll back the whole batch and the previous schema migrates in place', async t => {
  const { start, path } = fixture(t);
  const q = start();
  const batch = entry();
  batch.matches.push({ workflowId: 'not-authorized', input: { number: 9 } });
  assert.throws(() => q.enqueue(batch));
  assert.deepEqual(q.history('owner', config.id), []);
  q.enqueue(entry());
  const db = new DatabaseSync(path);
  db.exec('DROP INDEX leases; ALTER TABLE runs DROP COLUMN leaseId; ALTER TABLE runs DROP COLUMN leaseUntil; ALTER TABLE runs DROP COLUMN confirmed;');
  db.close();
  const migrated = start(async () => done);
  assert.equal(await migrated.tick(), true);
  assert.equal(migrated.history('owner', config.id)[0].status, 'completed');
});

test('an uncertain comment submission remains reserved after reopening the SQLite queue', async t => {
  const { start, advance } = fixture(t);
  const reservations = [];
  const send = async (run, checkpoint) => {
    reservations.push(checkpoint.reserveComment('issue-marker'));
    return { status: 'failed', detail: 'Lost response', retryable: true };
  };
  const first = start(send);
  first.enqueue(entry());
  await first.tick();
  advance(5100);
  const second = start(send);
  await second.tick();
  assert.deepEqual(reservations, [true, false]);
});

test('SQLite admission limits the whole batch, preserves duplicate acknowledgements and bounds retries', async t => {
  const { start } = fixture(t);
  const q = start(async () => ({ status: 'failed', detail: 'test' }),
    { rules: [config, { ...config, id: 'second' }], maxPending: 1 });
  const batch = entry();
  batch.matches.push({ workflowId: 'second', input: { number: 1 } });
  assert.throws(() => q.enqueue(batch), /queue full/);
  assert.equal(q.history('owner', config.id).length, 0);
  assert.equal(q.enqueue(entry()), 1);
  assert.equal(q.enqueue(entry()), 0);
  assert.throws(() => q.enqueue(entry(2)), /queue full/);
  await q.tick();
  const [failed] = q.history('owner', config.id);
  assert.equal(q.enqueue(entry(2)), 1);
  assert.throws(() => q.retry('owner', config.id, failed.id), /queue full/);
  await q.tick();
  assert.equal(q.retry('owner', config.id, failed.id), true);
  assert.throws(() => start(null, { maxPending: 0 }), /WORKFLOW_MAX_PENDING/);
});
