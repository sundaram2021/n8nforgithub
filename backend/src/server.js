import express from 'express';
import http from 'node:http';
import cors from 'cors';
import { originPolicy } from './settings.js';
import { initSocket } from './socket.js';
import { createWebhookHandler } from './webhook.js';
import { workflowRules } from './config.js';
import { createQueue } from './queue.js';
import { createPostgresQueue } from './postgres-queue.js';
import { createExecutor, notifyResult } from './execute.js';

export function createBackend({ env, registerWebhook, resolveUser, loadWorkflow, checkStorage, request, now }) {
  const app = express();
  const server = http.createServer(app);
  const allowed = originPolicy(env);
  const io = initSocket(server, resolveUser, allowed);
  server.requestTimeout = 20000;
  server.headersTimeout = 10000;
  let closing;
  const local = (userId, event, payload) => io.to(userId).emit(event, payload);
  const room = userId => ({
    emit(event, payload) {
      local(userId, event, payload);
      queue?.publish?.(userId, event, payload);
    },
  });
  const sharePreview = env.WORKFLOW_PG_PREVIEW === 'true';
  if (sharePreview && !env.WORKFLOW_POSTGRES_URL) {
    throw new Error('WORKFLOW_PG_PREVIEW requires WORKFLOW_POSTGRES_URL');
  }
  const rules = workflowRules(env);
  const approved = new Map(rules.map(rule => [rule.id, rule]));
  const queueFactory = env.WORKFLOW_POSTGRES_URL ? createPostgresQueue : createQueue;
  const queue = rules.length || sharePreview ? queueFactory({
    preview: sharePreview ? { secret: env.WEBHOOK_SECRET, emit: local } : undefined,
    connectionString: env.WORKFLOW_POSTGRES_URL,
    maxPending: Number(env.WORKFLOW_MAX_PENDING || 10_000),
    path: env.WORKFLOW_DB_PATH || './data/workflows.sqlite', rules, now,
    concurrency: Number(env.WORKFLOW_CONCURRENCY || 2),
    execute: createExecutor({ room, loadWorkflow, request }),
    notify: notifyResult(room),
  }) : null;

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (closing) return res.sendStatus(503);
    if (!allowed(req.get('origin'))) return res.sendStatus(403);
    next();
  });
  app.use(cors({ origin: true, methods: ['GET', 'POST'], allowedHeaders: ['Authorization', 'Content-Type'] }));

  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  let probe, expires = 0;
  app.get('/readyz', async (_req, res) => {
    // Collapse frequent readiness polls into one bounded upstream request.
    if (!probe || Date.now() >= expires) {
      expires = Date.now() + 5000;
      probe = Promise.all([queue?.ready(), checkStorage?.()]).then(() => true, () => false);
    }
    if (!await probe || closing) return res.status(503).json({ status: 'unavailable' });
    res.json({ status: 'ready' });
  });
  async function signIn(req, res, next) {
    const session = req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    try {
      const userId = session && await resolveUser(session);
      if (!userId) return res.status(401).json({ error: 'Sign in required' });
      req.userId = userId;
      next();
    } catch {
      return res.status(503).json({ error: 'Cannot verify session' });
    }
  }

  app.post('/register-webhook', signIn, express.json({ limit: '4kb', inflate: false }), async (req, res) => {
    const { userId, owner, repo, token } = req.body ?? {};
    if (typeof userId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(userId) ||
        typeof owner !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(owner) ||
        typeof repo !== 'string' || !/^[a-zA-Z0-9_.-]{1,100}$/.test(repo) || ['.', '..'].includes(repo) ||
        typeof token !== 'string' || !/^[a-zA-Z0-9_-]{1,512}$/.test(token)) {
      return res.status(400).json({ error: 'Invalid userId, owner, repo or token' });
    }
    if (req.userId !== userId) return res.status(403).json({ error: 'Wrong session' });
    if (!env.BACKEND_URL || !env.WEBHOOK_SECRET) {
      return res.status(500).json({ error: 'Webhook registration not configured' });
    }
    try {
      const data = await registerWebhook(userId, owner, repo, token);
      res.json({ message: 'Webhook registered successfully', id: data.id });
    } catch {
      res.status(500).json({ error: 'Failed to register webhook' });
    }
  });

  const callbacks = ['/webhooks/:userId/:repositoryId'];
  if (env.NODE_ENV !== 'production') callbacks.push('/webhooks/:userId');
  app.post(callbacks,
    express.raw({ type: 'application/json', inflate: false, limit: '1mb' }),
    createWebhookHandler({ secret: env.WEBHOOK_SECRET, rules, room, queue }),
  );

  const runPath = '/workflows/:id/runs';
  app.use(runPath, signIn, async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const config = approved.get(req.params.id);
    if (!config || (config.ownerId && req.userId !== config.ownerId)) {
      return req.method === 'GET' ? res.json({ runs: [] }) : res.sendStatus(404);
    }
    try {
      const workflow = await loadWorkflow(config.id, AbortSignal.timeout(5000));
      if (workflow?.id !== config.id || workflow.user_id !== req.userId || workflow.repo_name !== config.repo) {
        return res.sendStatus(404);
      }
    } catch {
      return res.status(503).json({ error: 'Cannot verify workflow ownership' });
    }
    next();
  });
  app.get(runPath, async (req, res) => {
    // Project only the owner-visible policy. The rule also contains tokens.
    const rule = approved.get(req.params.id);
    let runs;
    try {
      runs = await queue.history(req.userId, req.params.id);
    } catch {
      return res.status(503).json({ error: 'Cannot read workflow runs' });
    }
    res.json({
      runs,
      approval: { labels: rule.labels, ai: Boolean(rule.instruction), comment: rule.comment },
    });
  });
  app.post(runPath + '/:runId/retry', async (req, res) => {
    let accepted;
    try {
      accepted = await queue.retry(req.userId, req.params.id, req.params.runId);
    } catch {
      return res.status(503).json({ error: 'Cannot queue retry' });
    }
    if (!accepted) return res.status(409).json({ error: 'Run is not eligible for retry' });
    res.status(202).json({ status: 'queued' });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    res.status(error.status === 413 ? 413 : error.status === 400 ? 400 : 500)
      .json({ error: 'Request could not be processed' });
  });

  function close() {
    closing ??= new Promise(resolve => io.close(resolve)).then(() => queue?.close());
    return closing;
  }
  return { server, queue, close };
}
