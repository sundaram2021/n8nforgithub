import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const DAY = 86_400_000;
const MAX_ATTEMPTS = 3;
const iso = ms => ms === null ? null : new Date(ms).toISOString();

// Exactly one server process owns each database. Each state change commits
// synchronously so a successful webhook response always follows persistence.
export function createQueue({ path, config, execute, now = Date.now, notify = () => {} }) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY, workflowId TEXT NOT NULL, userId TEXT NOT NULL,
      delivery TEXT NOT NULL, digest TEXT NOT NULL, event TEXT NOT NULL, number INTEGER NOT NULL,
      approval TEXT NOT NULL, input TEXT, graph TEXT, matched INTEGER DEFAULT 0,
      status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, manual INTEGER DEFAULT 0,
      detail TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
      nextAttemptAt INTEGER,
      UNIQUE(workflowId, userId, delivery), UNIQUE(workflowId, userId, digest)
    );
    CREATE INDEX IF NOT EXISTS pending ON runs(status, nextAttemptAt);
    CREATE INDEX IF NOT EXISTS history ON runs(workflowId, userId, createdAt DESC);
  `);
  db.prepare(`UPDATE runs SET status=CASE WHEN attempts >= ? OR manual THEN 'failed' ELSE 'retrying' END,
              detail='Server restarted during execution', updatedAt=?,
              nextAttemptAt=CASE WHEN attempts >= ? OR manual THEN NULL ELSE ? END
              WHERE status='running'`).run(MAX_ATTEMPTS, now(), MAX_ATTEMPTS, now());

  function enqueue({ delivery, digest, event, userId, input }) {
    const stamp = now();
    const result = db.prepare(`INSERT INTO runs
      (id, workflowId, userId, delivery, digest, event, number, approval, input,
       status, detail, createdAt, updatedAt, nextAttemptAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'Waiting for worker', ?, ?, ?)
      ON CONFLICT DO NOTHING`).run(randomUUID(), config.id, userId, delivery,
        digest, event, input.number, config.approval, JSON.stringify(input), stamp, stamp, stamp);
    return result.changes === 1;
  }

  function history(userId, workflowId) {
    return db.prepare(`SELECT id, delivery, event, number, status, attempts, detail,
      createdAt, updatedAt, nextAttemptAt,
      (status='failed' AND manual=0 AND input IS NOT NULL AND createdAt > ?
        AND approval=?) AS canRetry FROM runs WHERE userId=? AND workflowId=?
      ORDER BY createdAt DESC, rowid DESC LIMIT 50`)
      .all(now() - DAY, config.approval, userId, workflowId)
      .map(row => ({ ...row, canRetry: Boolean(row.canRetry), createdAt: iso(row.createdAt),
        updatedAt: iso(row.updatedAt), nextAttemptAt: iso(row.nextAttemptAt) }));
  }

  function retry(userId, workflowId, id) {
    const stamp = now();
    return db.prepare(`UPDATE runs SET status='queued', manual=1, detail='Manual retry queued',
      nextAttemptAt=?, updatedAt=? WHERE id=? AND userId=? AND workflowId=? AND approval=?
      AND status='failed' AND manual=0 AND input IS NOT NULL AND createdAt > ?`)
      .run(stamp, stamp, id, userId, workflowId, config.approval, stamp - DAY).changes === 1;
  }

  function expire() {
    db.prepare(`UPDATE runs SET input=NULL WHERE createdAt <= ?
      AND status='failed' AND input IS NOT NULL`).run(now() - DAY);
    db.prepare(`DELETE FROM runs WHERE createdAt <= ?
      AND status IN ('completed','skipped','failed')`).run(now() - 30 * DAY);
  }

  async function processOne() {
    const run = db.prepare(`UPDATE runs SET status='running', attempts=attempts+1,
      updatedAt=?, nextAttemptAt=NULL, detail='In progress' WHERE id=(
        SELECT id FROM runs WHERE status IN ('queued','retrying') AND nextAttemptAt <= ?
        ORDER BY nextAttemptAt, rowid LIMIT 1
      ) RETURNING *`).get(now(), now());
    if (!run) return false;
    let result;
    if (run.approval !== config.approval || run.createdAt <= now() - DAY) {
      result = { status: 'skipped', detail: 'Approval changed or delivery expired' };
    } else {
      try {
        run.input = JSON.parse(run.input);
        result = await execute(run, {
          pinGraph: hash => db.prepare('UPDATE runs SET graph=? WHERE id=?').run(hash, run.id),
          recordMatch: () => db.prepare('UPDATE runs SET matched=1 WHERE id=?').run(run.id),
        });
      } catch {
        // Never put provider exceptions or raw response bodies in the ledger.
        result = { status: 'failed', detail: 'Unexpected execution error' };
      }
    }
    const retrying = result.retryable && run.attempts < MAX_ATTEMPTS && !run.manual;
    const status = retrying ? 'retrying' : result.status;
    const delay = Math.max(run.attempts === 1 ? 5000 : 30000, result.delay || 0);
    const next = retrying ? now() + delay : null;
    const retain = retrying || (status === 'failed' && !run.manual);
    db.prepare(`UPDATE runs SET status=?, detail=?, updatedAt=?, nextAttemptAt=?,
      input=CASE WHEN ? THEN input ELSE NULL END WHERE id=?`)
      .run(status, result.detail, now(), next, Number(retain), run.id);
    notify(run, status, result.detail);
    return true;
  }

  let active, timer, lastSweep = -Infinity;
  function tick() {
    if (!active) {
      if (now() - lastSweep >= 60_000) {
        expire();
        lastSweep = now();
      }
      active = processOne().finally(() => { active = null; });
    }
    return active;
  }

  function start() {
    if (timer) return;
    timer = setInterval(async () => {
      try { await tick(); } catch { console.error('Run queue error. Check database availability.'); }
    }, 500);
    timer.unref();
  }

  async function close() {
    clearInterval(timer);
    await active;
    db.close();
  }
  return { enqueue, history, retry, tick, start, close };
}
