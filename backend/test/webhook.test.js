import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createWebhookHandler, labelConfig } from '../src/webhook.js';

const env = {
  WEBHOOK_SECRET: 'test-secret',
  ISSUE_LABEL_WORKFLOW_ID: 'workflow-1',
  ISSUE_LABEL_REPOSITORY: 'sample/project',
  ISSUE_LABEL_REPOSITORY_ID: '37',
  ISSUE_LABEL_NAME: 'needs triage',
  ISSUE_LABEL_TOKEN: 'test-token',
};
const config = labelConfig(env);
const opened = {
  action: 'opened', repository: { full_name: 'sample/project', id: 37 }, issue: { number: 12 },
};
const trigger = { id: 't', data: { type: 'trigger', templateId: 'issues-trigger' } };
const action = { id: 'a', data: { type: 'action', templateId: 'add-issue-label' } };
const edge = { source: 't', target: 'a' };
const saved = {
  id: config.id, name: 'Triage', user_id: 'user-1', repo_name: config.repo,
  trigger_event: 'issues', is_editing: false, is_notification_stopped: false,
  elements: [trigger, action, edge],
};

async function deliver({
  event = 'issues', userId = saved.user_id, payload = opened,
  body = Buffer.from(JSON.stringify(payload, null, 2) + '\n'),
  signature = 'sha256=' + createHmac('sha256', env.WEBHOOK_SECRET).update(body).digest('hex'),
  workflow = saved, rule = config,
  reply = async () => Response.json([{ name: config.label }]),
} = {}) {
  const events = [], requests = [], reads = [];
  const handler = createWebhookHandler({
    secret: env.WEBHOOK_SECRET,
    config: rule,
    room: id => ({ emit: (type, data) => events.push({ id, type, data }) }),
    loadWorkflow: async (id, signal) => {
      reads.push({ id, signal });
      if (workflow instanceof Error) throw workflow;
      return workflow;
    },
    request: async (url, options) => {
      requests.push({ url, options });
      return reply();
    },
  });
  const res = {
    status(code) { this.code = code; return this; },
    send(message) { this.message = message; },
  };
  await handler({
    params: { userId }, body,
    headers: { 'x-hub-signature-256': signature, 'x-github-event': event },
  }, res);
  return { events, requests, reads, code: res.code, message: res.message };
}

test('signed raw JSON runs the saved graph and appends the confirmed label', async () => {
  const result = await deliver();
  assert.equal(result.code, 200);
  assert.equal(result.reads[0].id, config.id);
  assert.equal(result.requests.length, 1);
  const { url, options } = result.requests[0];
  assert.equal(url, 'https://api.github.com/repos/sample/project/issues/12/labels');
  assert.equal(options.signal, result.reads[0].signal);
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'error');
  assert.equal(options.headers.Authorization, 'Bearer test-token');
  assert.deepEqual(JSON.parse(options.body), { labels: ['needs triage'] });
  assert.deepEqual(result.events.map(item => item.type), [
    'github_event_received', 'workflow_execution_started', 'workflow_node_processing',
    'workflow_node_processed', 'workflow_execution_completed',
  ]);
  assert.ok(result.events.every(item => item.id === saved.user_id && item.data.repository === config.repo));
  assert.equal(result.events[3].data.nodeId, action.id);
  assert.equal(result.events[4].data.workflowId, saved.id);
  assert.doesNotMatch(JSON.stringify(result.events), /test-token|test-secret/);
});

test('automation is off by default, while signed preview events still work', async () => {
  const result = await deliver({ rule: labelConfig({}) });
  assert.deepEqual(result.events.map(item => item.type), ['github_event_received']);
  assert.equal(result.requests.length + result.reads.length, 0);
  for (const field of ['ISSUE_LABEL_TOKEN', 'ISSUE_LABEL_NAME', 'ISSUE_LABEL_REPOSITORY_ID',
    'ISSUE_LABEL_REPOSITORY', 'WEBHOOK_SECRET']) {
    assert.throws(() => labelConfig({ ...env, [field]: '' }));
  }
});

test('reject bad signatures and malformed bodies before emitting events', async () => {
  for (const [args, expected] of [
    [{ signature: '' }, 401], [{ signature: 'sha256=' + '0'.repeat(64) }, 401],
    [{ body: Buffer.from('{bad json') }, 400], [{ payload: null }, 400],
  ]) {
    const result = await deliver(args);
    assert.equal(result.code, expected);
    assert.equal(result.events.length + result.requests.length + result.reads.length, 0);
  }
});

test('only the configured repository, installation and opened issue can trigger a lookup', async () => {
  const installation = { id: 9 };
  const rule = labelConfig({ ...env, ISSUE_LABEL_INSTALLATION_ID: '9' });
  for (const args of [
    { event: 'pull_request' }, { event: 'ping' }, { payload: { ...opened, action: 'labeled' } },
    { payload: { ...opened, repository: { id: 99, full_name: config.repo } } },
    { payload: { ...opened, repository: { id: 37, full_name: 'another/project' } } },
    { payload: { ...opened, issue: { number: 12, pull_request: {} } } },
    { payload: { ...opened, issue: { number: '../12' } } },
    { payload: { ...opened, installation } }, { rule },
    { rule, payload: { ...opened, installation: { id: 10 } } },
  ]) {
    const result = await deliver(args);
    assert.equal(result.requests.length + result.reads.length, 0);
  }
  assert.equal((await deliver({ rule, payload: { ...opened, installation } })).requests.length, 1);
});

test('never run someone else’s graph, a paused graph or an unsupported path', async () => {
  for (const patch of [
    { user_id: 'other' }, { id: 'other' }, { repo_name: 'sample/other' }, { trigger_event: 'release' },
    { is_editing: true }, { is_notification_stopped: true }, { elements: [] },
    { elements: [trigger, action, { source: 'a', target: 't' }] },
    { elements: [trigger, { ...action, hidden: true }, edge] },
    { elements: [trigger, action, edge, { id: 'extra' }] },
    { elements: [trigger, { ...action, data: { type: 'action', templateId: 'close-issue' } }, edge] },
  ]) {
    const result = await deliver({ workflow: { ...saved, ...patch } });
    assert.equal(result.requests.length, 0);
    assert.equal(result.message, 'Workflow skipped');
  }
});

test('failed loads, timeouts, rejected writes and missing labels cannot report success', async () => {
  const failedLoad = await deliver({ workflow: new Error('sensitive details') });
  assert.equal(failedLoad.code, 502);
  assert.equal(failedLoad.requests.length, 0);
  for (const reply of [
    async () => { throw new Error('sensitive details'); },
    async () => Response.json({}, { status: 403 }),
    async () => Response.json([{ name: 'unrelated' }]),
  ]) {
    const result = await deliver({ reply });
    assert.equal(result.code, 502);
    assert.equal(result.events.at(-1).type, 'workflow_execution_failed');
    assert.doesNotMatch(JSON.stringify([result.message, result.events]), /sensitive|test-token|completed/);
  }
});
