import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DAY, LEASE, MAX_ATTEMPTS, runAttempt, validateLimits, worker } from './queue-worker.js';

const iso = ms => ms === null ? null : new Date(ms).toISOString();

function transaction(db, perform) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = perform();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

function open(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL');
  // Concurrent starters serialize migration of the original single-worker table.
  transaction(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY, workflowId TEXT NOT NULL, userId TEXT NOT NULL,
      delivery TEXT NOT NULL, digest TEXT NOT NULL, event TEXT NOT NULL, number INTEGER NOT NULL,
      approval TEXT NOT NULL, input TEXT, graph TEXT, matched INTEGER DEFAULT 0,
      status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, manual INTEGER DEFAULT 0,
      detail TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
      nextAttemptAt INTEGER,
      UNIQUE(workflowId, userId, delivery), UNIQUE(workflowId, userId, digest)
    )`);
    const columns = new Set(db.prepare('PRAGMA table_info(runs)').all().map(c => c.name));
    if (!columns.has('leaseId')) db.exec('ALTER TABLE runs ADD COLUMN leaseId TEXT');
    if (!columns.has('leaseUntil')) db.exec('ALTER TABLE runs ADD COLUMN leaseUntil INTEGER');
    if (!columns.has('confirmed')) db.exec('ALTER TABLE runs ADD COLUMN confirmed INTEGER DEFAULT 0');
    db.exec(`CREATE TABLE IF NOT EXISTS comment_attempts (
      marker TEXT PRIMARY KEY, runId TEXT NOT NULL, createdAt INTEGER NOT NULL
    );
      CREATE INDEX IF NOT EXISTS pending ON runs(status, nextAttemptAt);
      CREATE INDEX IF NOT EXISTS history ON runs(workflowId, userId, createdAt DESC);
      CREATE INDEX IF NOT EXISTS leases ON runs(status, leaseUntil);`);
  });
  return db;
}

// A database can be shared by processes on the same host. Each attempt has
// a fresh lease ID. Late responses from a previous owner cannot commit state.
export function createQueue({ path, config, rules = [config], execute, now = Date.now,
  notify = () => {}, concurrency = 2, maxPending = 10_000 }) {
  validateLimits(concurrency, maxPending);
  const byId = new Map(rules.map(rule => [rule.id, rule]));
  const ids = [...byId.keys()];
  const scope = `workflowId IN (${ids.map(() => '?').join(',')})`;
  const db = open(path);

  const pending = db.prepare(`SELECT 1 FROM runs WHERE status IN ('queued','retrying','running')
    LIMIT 1 OFFSET ?`);
  function checkCapacity() {
    if (pending.get(maxPending)) throw new Error('Workflow queue full');
  }

  const insert = db.prepare(`INSERT INTO runs
    (id, workflowId, userId, delivery, digest, event, number, approval, input,
     status, detail, createdAt, updatedAt, nextAttemptAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'Waiting for worker', ?, ?, ?)
    ON CONFLICT DO NOTHING`);
  function enqueue({ delivery, digest, event, userId, matches }) {
    const stamp = now();
    // One signed delivery may match several rules. Acknowledge the whole batch
    // only after every matching workflow has been committed or deduplicated.
    return transaction(db, () => {
      let count = 0;
      for (const { workflowId, input } of matches) {
        const rule = byId.get(workflowId);
        count += insert.run(randomUUID(), workflowId, userId, delivery, digest, event,
          input.number, rule.approval, JSON.stringify(input), stamp, stamp, stamp).changes;
      }
      if (count) checkCapacity();
      return count;
    });
  }

  function history(userId, workflowId) {
    const rule = byId.get(workflowId);
    if (!rule) return [];
    return db.prepare(`SELECT id, delivery, event, number, status, attempts, detail,
      createdAt, updatedAt, nextAttemptAt,
      (status='failed' AND manual=0 AND input IS NOT NULL AND createdAt > ?
        AND approval=?) AS canRetry FROM runs WHERE userId=? AND workflowId=?
      ORDER BY createdAt DESC, rowid DESC LIMIT 50`)
      .all(now() - DAY, rule.approval, userId, workflowId)
      .map(row => ({ ...row, canRetry: Boolean(row.canRetry), createdAt: iso(row.createdAt),
        updatedAt: iso(row.updatedAt), nextAttemptAt: iso(row.nextAttemptAt) }));
  }

  function retry(userId, workflowId, id) {
    const rule = byId.get(workflowId);
    if (!rule) return false;
    const stamp = now();
    return transaction(db, () => {
      const changed = db.prepare(`UPDATE runs SET status='queued', manual=1, detail='Manual retry queued',
        nextAttemptAt=?, updatedAt=? WHERE id=? AND userId=? AND workflowId=? AND approval=?
        AND status='failed' AND manual=0 AND input IS NOT NULL AND createdAt > ?`)
        .run(stamp, stamp, id, userId, workflowId, rule.approval, stamp - DAY).changes === 1;
      if (changed) checkCapacity();
      return changed;
    });
  }

  function expire() {
    db.prepare('DELETE FROM comment_attempts WHERE createdAt <= ?').run(now() - 30 * DAY);
    db.prepare(`UPDATE runs SET status='skipped', detail='Delivery expired', updatedAt=?,
      input=NULL, nextAttemptAt=NULL WHERE createdAt <= ? AND status IN ('queued','retrying')`)
      .run(now(), now() - DAY);
    db.prepare(`UPDATE runs SET input=NULL WHERE createdAt <= ?
      AND status='failed' AND input IS NOT NULL`).run(now() - DAY);
    db.prepare(`DELETE FROM runs WHERE createdAt <= ?
      AND status IN ('completed','skipped','failed')`).run(now() - 30 * DAY);
  }

  const recover = db.prepare(`UPDATE runs SET
    status=CASE WHEN confirmed THEN 'completed' WHEN attempts >= ? OR manual THEN 'failed' ELSE 'retrying' END,
    detail=CASE WHEN confirmed THEN detail ELSE 'Worker lease expired' END,
    updatedAt=?, nextAttemptAt=CASE WHEN confirmed OR attempts >= ? OR manual THEN NULL ELSE ? END,
    input=CASE WHEN confirmed OR manual THEN NULL ELSE input END, leaseId=NULL, leaseUntil=NULL
    WHERE status='running' AND (leaseUntil IS NULL OR leaseUntil <= ?)`);
  const claim = db.prepare(`UPDATE runs SET status='running', attempts=attempts+1,
    leaseId=?, leaseUntil=?, updatedAt=?, nextAttemptAt=NULL, detail='In progress' WHERE id=(
      SELECT id FROM runs WHERE status IN ('queued','retrying') AND nextAttemptAt <= ? AND ${scope}
      ORDER BY nextAttemptAt, rowid LIMIT 1
    ) RETURNING *`);
  const ownership = "WHERE id=? AND status='running' AND leaseId=? AND leaseUntil>?";
  const renew = db.prepare('UPDATE runs SET leaseUntil=? ' + ownership);
  const pin = db.prepare('UPDATE runs SET graph=? ' + ownership);
  const matched = db.prepare('UPDATE runs SET matched=1 ' + ownership);
  const confirmed = db.prepare('UPDATE runs SET confirmed=1, input=NULL, detail=? ' + ownership);
  const reserve = db.prepare('INSERT OR IGNORE INTO comment_attempts VALUES (?, ?, ?)');
  const rejected = db.prepare('DELETE FROM comment_attempts WHERE marker=? AND runId=?');
  const finish = db.prepare(`UPDATE runs SET status=?, detail=?, updatedAt=?, nextAttemptAt=?,
    input=CASE WHEN ? THEN input ELSE NULL END, leaseId=NULL, leaseUntil=NULL ${ownership}`);

  let lastSweep = -Infinity;
  async function processOne() {
    const stamp = now();
    if (stamp - lastSweep >= 60_000) {
      expire();
      lastSweep = stamp;
    }
    recover.run(MAX_ATTEMPTS, stamp, MAX_ATTEMPTS, stamp, stamp);
    const run = claim.get(randomUUID(), stamp + LEASE, stamp, stamp, ...ids);
    if (!run) return false;
    const rule = byId.get(run.workflowId);
    const controller = new AbortController();
    const guarded = (statement, ...args) => {
      controller.signal.throwIfAborted();
      if (statement.run(...args, run.id, run.leaseId, now()).changes !== 1) {
        controller.abort();
        throw new Error('Worker lease lost');
      }
    };
    const checkpoint = {
      signal: controller.signal,
      assertLease: () => guarded(renew, now() + LEASE),
      pinGraph: hash => guarded(pin, hash),
      recordMatch: () => guarded(matched),
      // A lost POST response is ambiguous. Reserve before sending, then leave
      // the marker in place so future attempts can only check for the comment.
      reserveComment: marker => transaction(db, () => {
        guarded(renew, now() + LEASE);
        return reserve.run(marker, run.id, now()).changes === 1;
      }),
      rejectComment: marker => transaction(db, () => {
        guarded(renew, now() + LEASE);
        rejected.run(marker, run.id);
      }),
      recordWrite: (detail = 'GitHub confirmed the labels') => {
        guarded(confirmed, detail);
        run.confirmed = 1;
        run.detail = detail;
      },
    };
    return runAttempt({
      run, rule, execute, checkpoint, controller, notify,
      expired: run.createdAt <= now() - DAY,
      finish: (status, detail, delay, retain) => finish.run(status, detail, now(),
        delay === null ? null : now() + delay, Number(retain), run.id, run.leaseId, now()).changes === 1,
    });
  }

  function ready() {
    db.prepare('SELECT 1 FROM runs LIMIT 1').get();
  }
  return { ready, enqueue, history, retry, ...worker({ concurrency, processOne, dispose: () => db.close() }) };
}
