import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createBackend } from '../src/server.js';

const env = {
  WEBHOOK_SECRET: 'secret', BACKEND_URL: 'https://example.test', ISSUE_LABEL_WORKFLOW_ID: 'flow',
  ISSUE_LABEL_REPOSITORY: 'owner/project', ISSUE_LABEL_REPOSITORY_ID: '42',
  ISSUE_LABEL_NAME: 'triage', ISSUE_LABEL_TOKEN: 'sensitive-test-token',
  ISSUE_LABEL_OWNER_ID: 'owner',
};
const workflow = {
  id: 'flow', user_id: 'owner', name: 'Example', repo_name: 'owner/project', trigger_event: 'issues',
  is_editing: false, is_notification_stopped: false, elements: [
    { id: 'a', data: { type: 'trigger', templateId: 'issues-trigger' } },
    { id: 'b', data: { type: 'action', templateId: 'add-issue-label' } },
    { source: 'a', target: 'b' },
  ],
};
const body = JSON.stringify({
  action: 'opened', sender: { id: 5, type: 'User' },
  repository: { full_name: env.ISSUE_LABEL_REPOSITORY, id: 42, private: false },
  issue: { number: 9, title: 'test', body: 'sensitive-issue-body', user: { id: 5, login: 'author' } },
}, null, 2);
const signature = 'sha256=' + createHmac('sha256', env.WEBHOOK_SECRET).update(body).digest('hex');
const endpoint = '/workflows/flow/runs';

async function fixture(t, options = {}) {
  const dir = mkdtempSync(join(process.cwd(), '.test-runs-'));
  const path = join(dir, 'db.sqlite');
  let server, base, time = Date.now();
  const calls = [];
  const services = {
    env: { ...env, WORKFLOW_DB_PATH: path }, now: () => time,
    resolveUser: async token => ['owner', 'other'].includes(token) ? token : null,
    loadWorkflow: async () => workflow,
    registerWebhook: async () => ({ id: 1 }),
    request: async (url, args) => {
      calls.push({ url, args });
      return Response.json([{ name: 'triage' }]);
    },
    ...options,
  };
  async function start() {
    server = createBackend(services);
    server.server.listen(0, '127.0.0.1');
    await once(server.server, 'listening');
    base = 'http://127.0.0.1:' + server.server.address().port;
  }
  t.after(async () => {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await start();
  const send = (delivery = 'delivery-1', sig = signature, user = 'owner') =>
    fetch(base + '/webhooks/' + user, {
      method: 'POST', body,
      headers: { 'Content-Type': 'application/json', 'X-GitHub-Event': 'issues',
        'X-Hub-Signature-256': sig, 'X-GitHub-Delivery': delivery },
    });
  const api = (route = endpoint, token = 'owner', method = 'GET') =>
    fetch(base + route, { method, headers: { Authorization: 'Bearer ' + token } });
  return {
    services, calls, send, api, path, tick: () => server.queue.tick(),
    startWorker: () => server.queue.start(),
    advance: ms => { time += ms; },
    list: async () => (await (await api()).json()).runs,
    restart: async () => { await server.close(); await start(); },
  };
}

test('real HTTP accepts raw signed bytes, persists before acknowledging and deduplicates across restart', async t => {
  const f = await fixture(t);
  assert.equal((await f.send('invalid', signature.slice(1))).status, 401);
  assert.equal((await f.send('')).status, 400);
  assert.equal((await f.send('other-room', signature, 'other')).status, 200);
  assert.equal((await f.send()).status, 202);
  assert.equal(f.calls.length, 0);
  assert.equal((await f.list())[0].status, 'queued');
  await f.restart();
  assert.equal(await (await f.send()).text(), 'Duplicate delivery');
  assert.equal(await (await f.send('another-id')).text(), 'Duplicate delivery');
  assert.equal((await f.api(endpoint, 'no-session')).status, 401);
  assert.deepEqual(await (await f.api(endpoint, 'other')).json(), { runs: [] });
  assert.equal((await f.api('/workflows/another/runs')).status, 200);
  f.startWorker();
  for (let i = 0; i < 30 && !f.calls.length; i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(f.calls.length, 1);
  const runs = await f.list();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].status, 'completed');
  assert.equal(runs[0].canRetry, false);
  assert.doesNotMatch(JSON.stringify(runs), /sensitive|author|owner\/project/);
  const db = new DatabaseSync(f.path, { readOnly: true });
  assert.equal(db.prepare('SELECT input FROM runs').get().input, null);
  db.close();
});

test('automatic retries respect provider backoff and stop after three attempts', async t => {
  const f = await fixture(t, { request: async () => new Response('sensitive', {
    status: 429, headers: { 'retry-after': '10' },
  }) });
  await f.send();
  await f.tick();
  f.advance(6000);
  assert.equal(await f.tick(), false);
  f.advance(4000);
  await f.tick();
  assert.equal((await f.list())[0].status, 'retrying');
  f.advance(30000);
  await f.tick();
  const [run] = await f.list();
  assert.equal(run.status, 'failed');
  assert.equal(run.attempts, 3);
  assert.equal(run.canRetry, true);
  assert.equal(run.nextAttemptAt, null);
  assert.doesNotMatch(run.detail, /sensitive/);
  const retry = endpoint + '/' + run.id + '/retry';
  assert.equal((await f.api(retry, 'other', 'POST')).status, 404);
  assert.equal((await f.api(retry, 'owner', 'POST')).status, 202);
  assert.equal((await f.api(retry, 'owner', 'POST')).status, 409);
  await f.tick();
  const [failed] = await f.list();
  assert.equal(failed.attempts, 4);
  assert.equal(failed.canRetry, false);
  assert.equal((await f.api(retry, 'owner', 'POST')).status, 409);
});

test('permanent failures have no automatic retry, and manual retry expires', async t => {
  const f = await fixture(t, { request: async () => new Response(null, { status: 403 }) });
  await f.send();
  await f.tick();
  const [run] = await f.list();
  assert.equal(run.status, 'failed');
  f.advance(86400001);
  await f.tick();
  assert.equal((await f.list())[0].canRetry, false);
  assert.equal((await f.api(endpoint + '/' + run.id + '/retry', 'owner', 'POST')).status, 409);
});

test('queued work cannot switch labels after a configuration change', async t => {
  const f = await fixture(t);
  await f.send();
  f.services.env.ISSUE_LABEL_NAME = 'different';
  await f.restart();
  await f.tick();
  assert.equal(f.calls.length, 0);
  assert.equal((await f.list())[0].status, 'skipped');
});

test('stale running jobs recover on startup and invalidated workflows cannot write', async t => {
  const f = await fixture(t);
  await f.send();
  const db = new DatabaseSync(f.path);
  db.exec("UPDATE runs SET status='running', attempts=1");
  db.close();
  f.services.loadWorkflow = async () => ({ ...workflow, is_editing: true });
  await f.restart();
  await f.tick();
  const [run] = await f.list();
  assert.equal(run.status, 'skipped');
  assert.equal(run.attempts, 2);
  assert.equal(f.calls.length, 0);
});

test('retries reuse a confirmed AI match without sending text twice', async t => {
  let classifications = 0, writes = 0;
  const instruction = 'Does this belong to support?';
  const elements = [
    ...workflow.elements.slice(0, 2),
    { id: 'm', data: { type: 'agent', templateId: 'ai-match', config: { instruction } } },
    { source: 'a', target: 'm' }, { source: 'm', target: 'b' },
  ];
  const f = await fixture(t);
  Object.assign(f.services.env, { AI_MATCH_INSTRUCTION: instruction, AI_MATCH_OPENAI_KEY: 'ai-test',
    AI_MATCH_MODEL: 'test', ISSUE_LABEL_ACTOR_IDS: '5' });
  f.services.loadWorkflow = async () => ({ ...workflow, elements });
  f.services.request = async url => {
    if (url.startsWith('https://api.openai.com/')) {
      classifications++;
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"match":true}' } }] });
    }
    if (++writes === 1) return new Response(null, { status: 503 });
    return Response.json([{ name: 'triage' }]);
  };
  await f.restart();
  await f.send();
  await f.tick();
  await f.restart();
  f.advance(5000);
  await f.tick();
  assert.equal((await f.list())[0].status, 'completed');
  assert.equal(classifications, 1);
  assert.equal(writes, 2);
});

test('one delivery queues each matching workflow atomically and only once', async t => {
  const f = await fixture(t);
  const rule = { id: 'flow', repo: 'owner/project', repoId: 42, ownerId: 'owner',
    tokenEnv: 'PROJECT_TOKEN', actors: [5], labels: ['triage'] };
  const rules = [rule,
    { ...rule, id: 'second', tokenEnv: 'SECOND_TOKEN', labels: ['backend', 'bug'] },
    { ...rule, id: 'another-user', ownerId: 'other' },
    { ...rule, id: 'other-repo', repo: 'owner/other', repoId: 101 },
    { ...rule, id: 'restricted', actors: [10] },
  ];
  Object.assign(f.services.env, { ISSUE_LABEL_WORKFLOW_ID: '', WORKFLOW_RULES: JSON.stringify(rules),
    PROJECT_TOKEN: 'first-token', SECOND_TOKEN: 'second-token' });
  f.services.loadWorkflow = async id => {
    const rule = rules.find(item => item.id === id);
    return { ...workflow, id, repo_name: rule.repo, user_id: rule.ownerId };
  };
  const results = [];
  f.services.request = async (url, options) => {
    const labels = JSON.parse(options.body).labels;
    results.push([options.headers.Authorization, labels]);
    return Response.json(labels.map(name => ({ name })));
  };
  await f.restart();
  assert.equal((await f.send()).status, 202);
  assert.equal(await (await f.send()).text(), 'Duplicate delivery');
  assert.equal((await f.list()).length, 1);
  for (const { id } of rules.slice(2)) {
    const { runs } = await (await f.api('/workflows/' + id + '/runs')).json();
    assert.deepEqual(runs, []);
  }
  await Promise.all([f.tick(), f.tick()]);
  assert.equal(await f.tick(), false);
  assert.deepEqual(results, [
    ['Bearer first-token', ['triage']], ['Bearer second-token', ['backend', 'bug']],
  ]);
  const { runs, approval } = await (await f.api('/workflows/second/runs')).json();
  assert.deepEqual(approval, { labels: ['backend', 'bug'], ai: false });
  assert.equal(runs.length, 1);
  assert.equal(runs[0].status, 'completed');
  assert.equal((await f.list())[0].status, 'completed');
  assert.notEqual(runs[0].id, (await f.list())[0].id);
});

test('a local chat server can classify without an API key and never receives external credentials', async t => {
  const { createServer } = await import('node:http');
  const f = await fixture(t);
  const calls = [];
  const model = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    calls.push({ path: req.url, headers: req.headers, body: JSON.parse(body) });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{"match":true}' } }] }));
  });
  model.listen(0, '127.0.0.1');
  await once(model, 'listening');
  t.after(() => model.close());
  const local = 'http://127.0.0.1:' + model.address().port + '/v1';
  const instruction = 'Does the issue concern a bug?';
  Object.assign(f.services.env, { AI_MATCH_INSTRUCTION: instruction, AI_MATCH_OPENAI_KEY: 'never-send-this',
    AI_MATCH_MODEL: 'local-test', ISSUE_LABEL_ACTOR_IDS: '5', AI_MATCH_BASE_URL: local,
    AI_MATCH_FORMAT: 'plain', AI_MATCH_BODY_LIMIT: '5' });
  f.services.loadWorkflow = async () => ({ ...workflow, elements: [
    ...workflow.elements.slice(0, 2),
    { id: 'm', data: { type: 'agent', templateId: 'ai-match', config: { instruction } } },
    { source: 'a', target: 'm' }, { source: 'm', target: 'b' },
  ] });
  const mockGitHub = f.services.request;
  f.services.request = (url, args) => url === local + '/chat/completions' ? fetch(url, args) : mockGitHub(url, args);
  await f.restart();
  await f.send();
  await f.tick();
  assert.equal((await f.list())[0].status, 'completed');
  assert.equal(f.calls.length, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/v1/chat/completions');
  assert.equal(calls[0].headers.authorization, undefined);
  assert.equal(calls[0].body.response_format, undefined);
  assert.equal(calls[0].body.temperature, 0);
  assert.equal(calls[0].body.max_tokens, 256);
  assert.equal(JSON.parse(calls[0].body.messages[1].content).body, 'sensi');
  assert.doesNotMatch(JSON.stringify(calls), /never-send-this|sensitive-test-token|sensitive-issue-body/);
});

test('the runs panel discloses approved labels and AI permission only to the verified owner', async t => {
  const f = await fixture(t);
  assert.deepEqual(await (await f.api()).json(), {
    runs: [], approval: { labels: ['triage'], ai: false },
  });
  assert.deepEqual(await (await f.api(endpoint, 'other')).json(), { runs: [] });
  f.services.loadWorkflow = async () => ({ ...workflow, user_id: 'other' });
  await f.restart();
  assert.equal((await f.api()).status, 404);
});
