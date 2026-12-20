// Only the explicit demo entry point starts these routes. No dotenv, Supabase,
// model client or GitHub client is loaded. Each run gets a new in-memory queue.
import express from 'express';
import { randomUUID, createHmac } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createBackend } from './server.js';

const repository = { id: 42, full_name: 'example/atlas', private: false };
const ownerId = 'demo';
const sender = { id: 7, type: 'User', login: 'octocat' };
const message = 'Thanks for the report. We will review the reproduction steps.';

export async function runExample({ kind, title, base, elements }) {
  if (!['issues', 'any', 'comment', 'pull_request'].includes(kind) ||
      typeof title !== 'string' || !title.trim() || title.length > 150 ||
      typeof base !== 'string' || base.length > 100 || !Array.isArray(elements)) {
    throw new Error('Invalid demo event');
  }
  const pr = kind === 'pull_request';
  const event = pr ? 'pull_request' : 'issues';
  const item = { number: 42, user: sender, title, body: 'Steps to reproduce', labels: [{ name: 'inbox' }],
    ...(pr ? { base: { repo: repository, ref: base }, draft: false } : {}) };
  const payload = JSON.stringify({ repository, sender, action: 'opened', [pr ? 'pull_request' : 'issue']: item });
  const rule = {
    id: kind, ownerId, repo: repository.full_name, repoId: repository.id, tokenEnv: 'DEMO_TOKEN',
    actors: [sender.id], ...(kind === 'comment'
      ? { comment: message, commentAuthorId: 88 }
      : { labels: [pr ? 'review' : 'triage'] }),
  };
  const workflow = { id: kind, user_id: ownerId, trigger_event: event, repo_name: repository.full_name,
    is_editing: false, is_notification_stopped: false, elements };
  const secret = randomUUID();
  let receipt = null;
  const backend = createBackend({
    env: { WORKFLOW_DB_PATH: ':memory:', DEMO_TOKEN: randomUUID(),
      WORKFLOW_RULES: JSON.stringify([rule]), WEBHOOK_SECRET: secret },
    resolveUser: async () => null,
    loadWorkflow: async () => workflow,
    request: async (url, options) => {
      const issue = 'https://api.github.com/repos/example/atlas/issues/42/';
      if (options.method === 'GET') {
        if (url === issue + 'comments?per_page=100&page=1') return Response.json([]);
        if (url === 'https://api.github.com/user') return Response.json({ id: 88 });
      }
      if (options.method === 'POST') {
        const data = JSON.parse(options.body);
        if (url === issue + 'labels') {
          receipt = data.labels.join(', ');
          return Response.json(data.labels.map(name => ({ name })));
        }
        if (url === issue + 'comments') {
          receipt = data.body.split('\n\n<!--')[0];
          return Response.json({ id: 1, user: { id: 88 }, body: data.body });
        }
      }
      throw new Error('Only demo requests are allowed');
    },
  });

  try {
    backend.server.listen(0, '127.0.0.1');
    await once(backend.server, 'listening');
    const url = 'http://127.0.0.1:' + backend.server.address().port + '/webhooks/' + ownerId;
    const headers = { 'content-type': 'application/json', 'x-github-event': event,
      'x-github-delivery': randomUUID(),
      'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(payload).digest('hex') };
    const deliver = () => fetch(url, { method: 'POST', body: payload, headers, redirect: 'error',
      signal: AbortSignal.timeout(5000) });
    const accepted = await deliver();
    if (accepted.status !== 202 || await accepted.text() !== 'Workflow queued') throw new Error('Webhook rejected');
    await backend.queue.tick();
    const replay = await deliver();
    const runs = backend.queue.history(ownerId, rule.id);
    if (replay.status !== 200 || await replay.text() !== 'Duplicate delivery' || runs.length !== 1) {
      throw new Error('Replay check failed');
    }
    const { status, detail } = runs[0];
    return { status, detail, receipt, replay: true };
  } finally {
    await backend.close();
  }
}

export function startDemo(port = 5050) {
  const app = express();
  const directory = fileURLToPath(new URL('../../frontend/.demo/', import.meta.url));
  let busy = false;
  app.use((req, res, next) => {
    const expected = '127.0.0.1:' + req.socket.localPort;
    if (req.headers.host !== expected || (req.headers.origin && req.headers.origin !== 'http://' + expected)) {
      return res.sendStatus(403);
    }
    res.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
    next();
  });
  app.get('/', (req, res) => res.redirect('/demo'));
  app.get('/demo', (req, res) => res.sendFile('index.html', { root: directory }));
  app.use(express.static(directory, { index: false }));
  app.post('/example', express.json({ limit: '32kb' }), async (req, res) => {
    if (!req.is('application/json')) return res.sendStatus(415);
    if (busy) return res.sendStatus(429);
    busy = true;
    try { res.json(await runExample(req.body)); }
    catch { res.status(400).json({ error: 'Check the sample event and workflow.' }); }
    finally { busy = false; }
  });
  return app.listen(port, '127.0.0.1');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = startDemo();
  server.once('listening', () => console.log('Open http://127.0.0.1:5050/demo · Local events only'));
}
