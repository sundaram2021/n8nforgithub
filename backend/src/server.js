import express from 'express';
import http from 'node:http';
import cors from 'cors';
import { initSocket } from './socket.js';
import { createWebhookHandler } from './webhook.js';
import { workflowRules } from './config.js';
import { createQueue } from './queue.js';
import { createExecutor, notifyResult } from './execute.js';

export function createBackend({ env, registerWebhook, resolveUser, loadWorkflow, request, now }) {
  const app = express();
  const server = http.createServer(app);
  const io = initSocket(server, resolveUser);
  const room = userId => io.to(userId);
  const rules = workflowRules(env);
  const approved = new Map(rules.map(rule => [rule.id, rule]));
  const queue = rules.length ? createQueue({
    path: env.WORKFLOW_DB_PATH || './data/workflows.sqlite', rules, now,
    concurrency: Number(env.WORKFLOW_CONCURRENCY || 2),
    execute: createExecutor({ room, loadWorkflow, request }),
    notify: notifyResult(room),
  }) : null;

  app.use(cors({ origin: '*' }));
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

  app.post('/register-webhook', signIn, express.json(), async (req, res) => {
    const { userId, owner, repo, token } = req.body ?? {};
    if (!userId || !owner || !repo || !token) {
      return res.status(400).json({ error: 'Missing userId, owner, repo or token' });
    }
    if (req.userId !== userId) return res.status(403).json({ error: 'Wrong session' });
    if (!env.BACKEND_URL || !env.WEBHOOK_SECRET) {
      return res.status(500).json({ error: 'Webhook registration not configured' });
    }
    try {
      const data = await registerWebhook(userId, owner, repo, token);
      res.json({ message: 'Webhook registered successfully', data });
    } catch {
      res.status(500).json({ error: 'Failed to register webhook' });
    }
  });

  app.post('/webhooks/:userId',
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
  app.get(runPath, (req, res) => {
    // Project only the owner-visible policy. The rule also contains tokens.
    const rule = approved.get(req.params.id);
    res.json({
      runs: queue.history(req.userId, req.params.id),
      approval: { labels: rule.labels, ai: Boolean(rule.instruction), comment: rule.comment },
    });
  });
  app.post(runPath + '/:runId/retry', (req, res) => {
    const accepted = queue.retry(req.userId, req.params.id, req.params.runId);
    if (!accepted) return res.status(409).json({ error: 'Run is not eligible for retry' });
    res.status(202).json({ status: 'queued' });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    res.status(error.status === 413 ? 413 : error.status === 400 ? 400 : 500)
      .json({ error: 'Request could not be processed' });
  });

  async function close() {
    const closed = new Promise(resolve => io.close(resolve));
    await closed;
    await queue?.close();
  }
  return { server, queue, close };
}
