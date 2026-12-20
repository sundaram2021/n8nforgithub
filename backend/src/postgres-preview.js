import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from 'node:crypto';

// NOTIFY has a small payload limit and other database roles can listen. Pass
// only an opaque reference. Keep the transient event, including its destination,
// authenticated and encrypted with a key distinct from the webhook signing key.
export const previewSchema = `
  CREATE UNLOGGED TABLE IF NOT EXISTS workflow_queue.preview (
    id text PRIMARY KEY, packet bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS preview_expiry ON workflow_queue.preview(created_at)`;

export const previewApplication = 'n8nforgithub-preview-' + randomUUID();
const channel = 'workflow_queue_preview';
const lifetime = "now() - interval '30 seconds'";

export function createPreviewRelay({ pool, secret, emit }) {
  if (typeof secret !== 'string' || secret.trim().length < 32) {
    throw new Error('WORKFLOW_PG_PREVIEW requires a WEBHOOK_SECRET of at least 32 characters');
  }
  const key = hkdfSync('sha256', secret, '', 'n8nforgithub/preview/v1', 32);
  const sender = randomUUID();
  const pending = new Set();
  let listener, connecting, timer, closed = false;

  const report = () => console.error('Workflow preview relay unavailable.');
  // Preview is best effort. Drop excess events instead of letting a slow
  // subscription exhaust the connections needed for durable work.
  function dispatch(work) {
    if (closed || pending.size >= 32 || pool.waitingCount) return;
    const task = work().catch(report).finally(() => pending.delete(task));
    pending.add(task);
  }

  function publish(userId, event, payload) {
    dispatch(async () => {
      const id = sender + ':' + randomUUID();
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      cipher.setAAD(Buffer.from(id));
      const encrypted = cipher.update(JSON.stringify({ userId, event, payload }));
      const packet = Buffer.concat([nonce, encrypted, cipher.final(), cipher.getAuthTag()]);
      await pool.query(`WITH sent AS (INSERT INTO workflow_queue.preview (id, packet)
        VALUES ($1, $2) RETURNING id) SELECT pg_notify('${channel}', id) FROM sent`, [id, packet]);
    });
  }

  function receive({ payload: id }) {
    if (!/^[a-f0-9-]{36}:[a-f0-9-]{36}$/.test(id) || id.startsWith(sender + ':')) return;
    dispatch(async () => {
      const [row] = (await pool.query(`SELECT packet FROM workflow_queue.preview
        WHERE id=$1 AND created_at > ${lifetime}`, [id])).rows;
      if (!row || closed) return;
      const packet = row.packet;
      const decipher = createDecipheriv('aes-256-gcm', key, packet.subarray(0, 12));
      decipher.setAAD(Buffer.from(id));
      decipher.setAuthTag(packet.subarray(-16));
      const body = Buffer.concat([decipher.update(packet.subarray(12, -16)), decipher.final()]);
      const { userId, event, payload } = JSON.parse(body.toString('utf8'));
      emit(userId, event, payload);
    });
  }

  async function subscribe() {
    const client = await pool.connect();
    let released = false;
    function disconnect() {
      if (released) return;
      released = true;
      listener = undefined;
      client.removeListener('notification', receive);
      client.release(true);
    }
    client.once('error', disconnect);
    client.once('end', disconnect);
    client.on('notification', receive);
    try {
      await client.query("SELECT set_config('application_name', $1, false)", [previewApplication]);
      await client.query(`LISTEN ${channel}`);
      if (closed) return disconnect();
      if (released) throw new Error('Preview subscription interrupted');
      listener = { client, disconnect };
    } catch (error) {
      disconnect();
      throw error;
    }
  }

  async function ready() {
    if (closed) throw new Error('Preview relay closed');
    if (!listener) {
      connecting ??= subscribe().finally(() => { connecting = undefined; });
      await connecting;
    }
    if (listener) {
      const current = listener;
      try { await current.client.query('SELECT 1'); } catch (error) {
        current.disconnect();
        throw error;
      }
    }
    if (!timer && !closed) {
      timer = setInterval(async () => {
        try {
          await ready();
          await pool.query(`DELETE FROM workflow_queue.preview WHERE created_at <= ${lifetime}`);
        } catch { report(); }
      }, 10_000);
      timer.unref();
    }
  }

  async function close() {
    closed = true;
    clearInterval(timer);
    listener?.disconnect();
    await Promise.allSettled([...pending, connecting]);
  }
  return { ready, close, publish };
}
