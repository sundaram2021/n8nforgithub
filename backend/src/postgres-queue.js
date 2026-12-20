import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createPreviewRelay, previewSchema } from './postgres-preview.js';
import { LEASE, MAX_ATTEMPTS, runAttempt, validateLimits, worker } from './queue-worker.js';

// Use a dedicated database and role. Keep private queue data out of the public
// schema, especially when the host also serves a REST API.
const schema = `
  CREATE SCHEMA IF NOT EXISTS workflow_queue;
  REVOKE ALL ON SCHEMA workflow_queue FROM PUBLIC;
  CREATE TABLE IF NOT EXISTS workflow_queue.runs (
    id text PRIMARY KEY, workflow_id text NOT NULL, user_id text NOT NULL,
    delivery text NOT NULL, digest text NOT NULL, event text NOT NULL, number bigint NOT NULL,
    approval text NOT NULL, input text, graph text, matched boolean NOT NULL DEFAULT false,
    status text NOT NULL DEFAULT 'queued', detail text NOT NULL DEFAULT 'Waiting for worker',
    attempts integer NOT NULL DEFAULT 0, manual boolean NOT NULL DEFAULT false,
    confirmed boolean NOT NULL DEFAULT false, lease_id text, lease_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    next_attempt_at timestamptz DEFAULT statement_timestamp(),
    UNIQUE(workflow_id, user_id, delivery), UNIQUE(workflow_id, user_id, digest)
  );
  CREATE INDEX IF NOT EXISTS pending ON workflow_queue.runs(next_attempt_at, id)
    WHERE status IN ('queued', 'retrying');
  CREATE INDEX IF NOT EXISTS active ON workflow_queue.runs(status)
    WHERE status IN ('queued','retrying','running');
  CREATE INDEX IF NOT EXISTS leases ON workflow_queue.runs(lease_until) WHERE status='running';
  CREATE INDEX IF NOT EXISTS history ON workflow_queue.runs(workflow_id, user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS expiry ON workflow_queue.runs(created_at);
  CREATE TABLE IF NOT EXISTS workflow_queue.comment_attempts (
    marker text PRIMARY KEY, run_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS comment_expiry ON workflow_queue.comment_attempts(created_at);
`;

function connection(url) {
  try {
    const parsed = new URL(url);
    const { protocol, hostname, username, password, pathname, port, searchParams, hash } = parsed;
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);
    const mode = searchParams.get('sslmode') ?? (local ? 'disable' : 'verify-full');
    if (!['postgres:', 'postgresql:'].includes(protocol) || !hostname || !username ||
        !/^\/[^/]+$/.test(pathname) || hash || port === '0' ||
        [...searchParams.keys()].some(key => key !== 'sslmode') || searchParams.size > 1 ||
        !(mode === 'verify-full' || (local && mode === 'disable'))) throw new Error();
    return {
      host: hostname.replace(/^\[|\]$/g, ''), port: Number(port || 5432),
      user: decodeURIComponent(username), password: decodeURIComponent(password),
      database: decodeURIComponent(pathname.slice(1)),
      ssl: mode === 'verify-full' ? { rejectUnauthorized: true } : false,
    };
  } catch {
    // URL parsing errors may contain the full password.
    throw new Error('Invalid WORKFLOW_POSTGRES_URL. Supply a database and user with sslmode=verify-full or use loopback.');
  }
}

async function transaction(pool, work) {
  const client = await pool.connect();
  let destroy = false;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { destroy = true; }
    throw error;
  } finally {
    client.release(destroy);
  }
}

// Lease comparisons and persisted timestamps use the database clock. A worker
// with a skewed system clock cannot reclaim a healthy peer's job.
const recover = `UPDATE workflow_queue.runs SET
  status=CASE WHEN confirmed THEN 'completed' WHEN attempts >= $1 OR manual THEN 'failed' ELSE 'retrying' END,
  detail=CASE WHEN confirmed THEN detail ELSE 'Worker lease expired' END,
  updated_at=statement_timestamp(),
  next_attempt_at=CASE WHEN confirmed OR attempts >= $1 OR manual THEN NULL ELSE statement_timestamp() END,
  input=CASE WHEN confirmed OR manual THEN NULL ELSE input END, lease_id=NULL, lease_until=NULL
  WHERE id IN (SELECT id FROM workflow_queue.runs WHERE status='running'
    AND lease_until <= statement_timestamp() ORDER BY lease_until LIMIT 100 FOR UPDATE SKIP LOCKED)`;

const claim = `UPDATE workflow_queue.runs SET status='running', attempts=attempts+1,
  lease_id=$1, lease_until=clock_timestamp()+$2 * interval '1 millisecond',
  updated_at=statement_timestamp(), next_attempt_at=NULL, detail='In progress'
  WHERE id=(SELECT id FROM workflow_queue.runs WHERE status IN ('queued','retrying')
    AND next_attempt_at <= statement_timestamp() AND workflow_id=ANY($3::text[])
    ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
  RETURNING id, workflow_id AS "workflowId", user_id AS "userId", delivery, event,
    number::float8 AS number, graph, matched, approval, attempts, input, manual, confirmed,
    created_at <= statement_timestamp() - interval '24 hours' AS expired`;

const ownership = "WHERE id=$1 AND lease_id=$2 AND status='running' AND lease_until>clock_timestamp()";
const renew = "lease_until=clock_timestamp()+$3 * interval '1 millisecond'";

export function createPostgresQueue({ connectionString, rules, execute, preview, notify = () => {},
  concurrency = 2, maxPending = 10_000 }) {
  validateLimits(concurrency, maxPending);
  const byId = new Map(rules.map(rule => [rule.id, rule]));
  const ids = [...byId.keys()];
  const pool = new Pool({
    ...connection(connectionString), application_name: 'n8nforgithub',
    max: concurrency + (preview ? 3 : 2), connectionTimeoutMillis: 3000, lock_timeout: 3000,
    keepAlive: true, keepAliveInitialDelayMillis: 10_000,
    statement_timeout: 10_000, query_timeout: 12_000, idle_in_transaction_session_timeout: 15_000,
  });
  pool.on('error', () => console.error('Workflow database connection lost.'));
  const relay = preview && createPreviewRelay({ pool, ...preview });
  let initialization;
  function initialize() {
    // A transaction-scoped lock also serializes two first boots on an empty DB.
    initialization ??= transaction(pool, async client => {
      await client.query('SELECT pg_advisory_xact_lock(821775, 1)');
      await client.query(schema);
      if (relay) await client.query(previewSchema);
    }).catch(error => {
      initialization = undefined;
      throw error;
    });
    return initialization;
  }
  async function ready() {
    await initialize();
    await pool.query('SELECT 1 FROM workflow_queue.runs LIMIT 1');
    await relay?.ready();
  }

  // Admit a whole delivery or a single manual retry. Only admission needs this
  // lock. Claims, checkpoints and completions can proceed on other connections.
  async function admit(write) {
    await initialize();
    return transaction(pool, async client => {
      await client.query('SELECT pg_advisory_xact_lock(821775, 2)');
      const { rowCount } = await write(client);
      if (rowCount) {
        const excess = await client.query(`SELECT 1 FROM workflow_queue.runs
          WHERE status IN ('queued', 'retrying', 'running') LIMIT 1 OFFSET $1`, [maxPending]);
        if (excess.rowCount) throw new Error('Workflow queue full');
      }
      return rowCount;
    });
  }

  async function enqueue({ delivery, digest, event, userId, matches }) {
    if (!matches.length) return 0;
    const args = [delivery, digest, event, userId];
    const rows = matches.map(({ workflowId, input }) => {
      const offset = args.length;
      args.push(randomUUID(), workflowId, input.number, byId.get(workflowId).approval, JSON.stringify(input));
      return `($1,$2,$3,$4,$${offset + 1},$${offset + 2},$${offset + 3},$${offset + 4},$${offset + 5})`;
    });
    return admit(client => client.query(`INSERT INTO workflow_queue.runs
      (delivery, digest, event, user_id, id, workflow_id, number, approval, input)
      VALUES ${rows.join(',')} ON CONFLICT DO NOTHING`, args));
  }

  async function history(userId, workflowId) {
    const rule = byId.get(workflowId);
    if (!rule) return [];
    await initialize();
    const result = await pool.query(`SELECT id, delivery, event, number::float8 AS number,
      status, attempts, detail, created_at AS "createdAt", updated_at AS "updatedAt",
      next_attempt_at AS "nextAttemptAt", (status='failed' AND NOT manual AND input IS NOT NULL
        AND created_at > statement_timestamp()-interval '24 hours' AND approval=$3) AS "canRetry"
      FROM workflow_queue.runs WHERE user_id=$1 AND workflow_id=$2
      ORDER BY created_at DESC, id DESC LIMIT 50`, [userId, workflowId, rule.approval]);
    return result.rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(), nextAttemptAt: row.nextAttemptAt?.toISOString() ?? null }));
  }

  async function retry(userId, workflowId, id) {
    const rule = byId.get(workflowId);
    if (!rule) return false;
    const count = await admit(client => client.query(`UPDATE workflow_queue.runs SET
      status='queued', manual=true, detail='Manual retry queued',
      next_attempt_at=statement_timestamp(), updated_at=statement_timestamp()
      WHERE id=$1 AND user_id=$2 AND workflow_id=$3 AND approval=$4
        AND status='failed' AND NOT manual AND input IS NOT NULL
        AND created_at > statement_timestamp()-interval '24 hours'`, [id, userId, workflowId, rule.approval]));
    return count === 1;
  }

  // Bounded batches keep maintenance from blocking workers on large histories.
  async function expire() {
    await pool.query(`DELETE FROM workflow_queue.comment_attempts WHERE marker IN
      (SELECT marker FROM workflow_queue.comment_attempts WHERE created_at <= now()-interval '720 hours'
        LIMIT 1000 FOR UPDATE SKIP LOCKED)`);
    await pool.query(`UPDATE workflow_queue.runs SET input=NULL, next_attempt_at=NULL,
      status=CASE WHEN status='failed' THEN status ELSE 'skipped' END,
      detail=CASE WHEN status='failed' THEN detail ELSE 'Delivery expired' END,
      updated_at=statement_timestamp() WHERE id IN
      (SELECT id FROM workflow_queue.runs WHERE created_at <= now()-interval '24 hours'
        AND input IS NOT NULL AND status IN ('failed','queued','retrying')
        LIMIT 1000 FOR UPDATE SKIP LOCKED)`);
    await pool.query(`DELETE FROM workflow_queue.runs WHERE id IN
      (SELECT id FROM workflow_queue.runs WHERE created_at <= now()-interval '720 hours'
        AND status IN ('completed','skipped','failed') LIMIT 1000 FOR UPDATE SKIP LOCKED)`);
  }

  let lastSweep = -Infinity;
  async function processOne() {
    await initialize();
    if (Date.now() - lastSweep >= 60_000) {
      lastSweep = Date.now();
      await expire();
    }
    await pool.query(recover, [MAX_ATTEMPTS]);
    const leaseId = randomUUID();
    const [run] = (await pool.query(claim, [leaseId, LEASE, ids])).rows;
    if (!run) return false;
    const controller = new AbortController();
    const guarded = async (client, clause, ...args) => {
      controller.signal.throwIfAborted();
      try {
        const result = await client.query(`UPDATE workflow_queue.runs SET ${clause} ${ownership}`,
          [run.id, leaseId, ...args]);
        if (result.rowCount !== 1) throw new Error('Worker lease lost');
      } catch (error) {
        // A dropped connection can hide a successful confirmation. Leave the
        // row for lease recovery instead of overwriting it with a new retry.
        controller.abort();
        throw error;
      }
    };
    const checkpoint = {
      signal: controller.signal,
      assertLease: () => guarded(pool, renew, LEASE),
      pinGraph: hash => guarded(pool, 'graph=$3', hash),
      recordMatch: () => guarded(pool, 'matched=true'),
      reserveComment: marker => transaction(pool, async client => {
        await guarded(client, renew, LEASE);
        const result = await client.query(`INSERT INTO workflow_queue.comment_attempts(marker,run_id)
          VALUES ($1,$2) ON CONFLICT DO NOTHING`, [marker, run.id]);
        return result.rowCount === 1;
      }),
      rejectComment: marker => transaction(pool, async client => {
        await guarded(client, renew, LEASE);
        await client.query('DELETE FROM workflow_queue.comment_attempts WHERE marker=$1 AND run_id=$2',
          [marker, run.id]);
      }),
      recordWrite: async (detail = 'GitHub confirmed the labels') => {
        await guarded(pool, 'confirmed=true, input=NULL, detail=$3', detail);
        run.confirmed = true;
        run.detail = detail;
      },
    };
    return runAttempt({
      run, rule: byId.get(run.workflowId), expired: run.expired, execute, checkpoint, controller, notify,
      finish: async (status, detail, delay, retain) => {
        const result = await pool.query(`UPDATE workflow_queue.runs SET
          status=$3, detail=$4, updated_at=statement_timestamp(),
          next_attempt_at=statement_timestamp()+$5 * interval '1 millisecond',
          input=CASE WHEN $6 THEN input ELSE NULL END, lease_id=NULL, lease_until=NULL ${ownership}`,
        [run.id, leaseId, status, detail, delay, retain]);
        return result.rowCount === 1;
      },
    });
  }

  async function dispose() {
    await relay?.close();
    await pool.end();
  }
  const jobs = worker({ concurrency, processOne, dispose });
  if (!ids.length) jobs.start = () => {}; // preview-only installation
  return { ready, enqueue, history, retry, publish: relay?.publish, ...jobs };
}
