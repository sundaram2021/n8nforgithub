import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createWebhookHandler } from '../src/webhook.js';
import { labelConfig, workflowRules } from '../src/config.js';
import { matches } from '../src/workflow.js';
import { createExecutor, notifyResult } from '../src/execute.js';
import { createQueue } from '../src/queue.js';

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
  action: 'opened', repository: { full_name: 'sample/project', id: 37, private: false },
  sender: { id: 1, type: 'User' },
  issue: { number: 12, user: { id: 1, login: 'octocat' }, title: 'Bug report', body: 'broken' },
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
  const services = {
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
  };
  const queue = rule && createQueue({
    path: ':memory:', config: rule, execute: createExecutor(services),
    notify: notifyResult(services.room, rule),
  });
  const handler = createWebhookHandler({ ...services, queue, secret: env.WEBHOOK_SECRET });
  const res = {
    status(code) { this.code = code; return this; },
    send(message) { this.message = message; },
  };
  await handler({
    params: { userId }, body,
    headers: { 'x-hub-signature-256': signature, 'x-github-event': event, 'x-github-delivery': 'delivery-1' },
  }, res);
  await queue?.tick();
  const run = queue?.history(userId, config.id)[0];
  await queue?.close();
  return { events, requests, reads, code: res.code, message: res.message, run };
}

test('signed raw JSON runs the saved graph and appends the confirmed label', async () => {
  const result = await deliver();
  assert.equal(result.code, 202);
  assert.equal(result.run.status, 'completed');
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
    { payload: { ...opened, sender: { id: 2, type: 'User' } } },
    { payload: { ...opened, sender: { id: 1, type: 'Bot' } } },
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
    { elements: [trigger, { ...action, data: { ...action.data, config: { label: 'other' } } }, edge] },
    { elements: [trigger, action, edge, {source:'a',target:'t'}, {id:'b',data:{}}] },
    { elements: [trigger, action, { source: 'a', target: 't' }] },
    { elements: [trigger, { ...action, hidden: true }, edge] },
    { elements: [trigger, action, edge, { id: 'extra' }] },
    { elements: [trigger, { ...action, data: { type: 'action', templateId: 'close-issue' } }, edge] },
  ]) {
    const result = await deliver({ workflow: { ...saved, ...patch } });
    assert.equal(result.requests.length, 0);
    assert.equal(result.run.status, 'skipped');
  }
});

test('failed loads, timeouts, rejected writes and missing labels cannot report success', async () => {
  const failedLoad = await deliver({ workflow: new Error('sensitive details') });
  assert.equal(failedLoad.run.status, 'retrying');
  assert.equal(failedLoad.requests.length, 0);
  for (const reply of [
    async () => { throw new Error('sensitive details'); },
    async () => Response.json({}, { status: 403 }),
    async () => Response.json([{ name: 'unrelated' }]),
  ]) {
    const result = await deliver({ reply });
    assert.ok(['failed','retrying'].includes(result.run.status));
    assert.equal(result.events.at(-1).type, 'workflow_execution_' + result.run.status);
    assert.doesNotMatch(JSON.stringify([result.message, result.events]), /sensitive|test-token|completed/);
  }
});

function path(...nodes) {
  return [...nodes, ...nodes.slice(1).map((node, i) => ({ source: nodes[i].id, target: node.id }))];
}
const filter = { id: 'filter', data: { type: 'condition', templateId: 'condition',
  config: { field: 'title', operator: 'starts_with', value: 'bug' } } };
const instruction = 'Is this a bug report?';
const agent = { id: 'agent', data: { type: 'agent', templateId: 'ai-match', config: { instruction } } };
const withAI = { ...env, ISSUE_LABEL_ACTOR_IDS: '1,2', AI_MATCH_OPENAI_KEY: 'ai-key',
  AI_MATCH_MODEL: 'test-model', AI_MATCH_INSTRUCTION: instruction };
const aiRule = labelConfig(withAI);
const aiWorkflow = { ...saved, elements: path(trigger, filter, agent, action) };
const aiResult = content => Response.json({
  choices: [{ message: { content }, finish_reason: 'stop' }],
});

test('case insensitive conditions support labels, negative matches, author, body and PR metadata', () => {
  const input = { label: ['Frontend', 'bug'], author: 'OctoCat', body: 'HELLO', draft: 'false' };
  assert.equal(matches(input, { field: 'label', operator: 'equals', value: ' BUG ' }), true);
  assert.equal(matches(input, { field: 'label', operator: 'not_contains', value: 'end' }), false);
  assert.equal(matches(input, { field: 'body', operator: 'contains', value: 'ell' }), true);
  assert.equal(matches(input, { field: 'author', operator: 'starts_with', value: 'octo' }), true);
  assert.equal(matches(input, { field: 'draft', operator: 'equals', value: 'false' }), true);
  assert.equal(matches(input, { field: 'base', operator: 'not_contains', value: 'main' }), false);
});

test('PR labeling requires a matching base repository, PR trigger and PR action', async () => {
  const pr = { ...opened.issue, base: { ref: 'main', repo: { id: 37 } } };
  const payload = { ...opened, issue: undefined, pull_request: pr };
  const workflow = { ...saved, trigger_event: 'pull_request', elements: path(
    { ...trigger, data: { ...trigger.data, templateId: 'pull_request-trigger' } },
    { ...filter, data: { ...filter.data, config: { field: 'base', operator: 'equals', value: 'MAIN' } } },
    { ...action, data: { ...action.data, templateId: 'add-pr-label' } },
  ) };
  const good = await deliver({ event: 'pull_request', workflow, payload });
  assert.equal(good.run.status, 'completed');
  assert.equal(good.requests.length, 1);
  const wrongBase = { ...pr, base: { ref: 'main', repo: { id: 72 } } };
  assert.equal((await deliver({ event: 'pull_request', workflow,
    payload: { ...payload, pull_request: wrongBase } })).requests.length, 0);
  assert.equal((await deliver({ event: 'pull_request', payload })).requests.length, 0);
});

test('AI needs explicit operator approval, matching actors, privacy and successful filters', async () => {
  assert.throws(() => labelConfig({ ...withAI, ISSUE_LABEL_ACTOR_IDS: '' }));
  for (const args of [
    { rule: config }, { rule: labelConfig({ ...withAI, ISSUE_LABEL_ACTOR_IDS: '2' }) },
    { rule: labelConfig({ ...withAI, AI_MATCH_INSTRUCTION: 'different' }) },
    { payload: { ...opened, repository: { ...opened.repository, private: true } } },
    { payload: { ...opened, issue: { ...opened.issue, title: 'unrelated' } } },
    { workflow: { ...saved, elements: path(trigger, agent, filter, action) } },
    { workflow: { ...saved, elements: path(trigger, agent, { ...agent, id: 'dup' }, action) } },
  ]) {
    const result = await deliver({ rule: aiRule, workflow: aiWorkflow, ...args });
    assert.equal(result.requests.length, 0);
  }
});

test('AI receives only the title and bounded body before a confirmed GitHub write', async () => {
  let calls = 0;
  const result = await deliver({ rule: aiRule, workflow: aiWorkflow,
    payload: { ...opened, issue: { ...opened.issue, body: 'x'.repeat(5000) } },
    reply: async () => ++calls === 1 ? aiResult('{"match":true}') : Response.json([{ name: config.label }]),
  });
  assert.equal(result.run.status, 'completed');
  assert.equal(result.requests.length, 2);
  const [model, github] = result.requests;
  assert.equal(model.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(model.options.headers.Authorization, 'Bearer ai-key');
  assert.equal(github.options.headers.Authorization, 'Bearer test-token');
  const body = JSON.parse(model.options.body);
  assert.equal(body.store, false);
  assert.equal(body.response_format.json_schema.strict, true);
  assert.deepEqual(JSON.parse(body.messages[1].content), { title: 'Bug report', body: 'x'.repeat(4000) });
  assert.doesNotMatch(model.options.body, /sample\/project|octocat|test-token/);
  assert.equal(result.reads.length, 2);
});

test('a negative, refused, truncated or malformed AI reply never writes to GitHub', async () => {
  for (const response of [
    aiResult('{"match":false}'), aiResult('{"match":true,"label":"other"}'),
    aiResult('{"match":"yes"}'), aiResult('not JSON'),
    Response.json({ choices: [{ message: { refusal: 'no' }, finish_reason: 'stop' }] }),
    Response.json({ choices: [{ message: { content: '{"match":true}' }, finish_reason: 'length' }] }),
  ]) {
    const result = await deliver({ rule: aiRule, workflow: aiWorkflow, reply: async () => response });
    assert.equal(result.requests.length, 1);
    assert.ok(['failed', 'skipped'].includes(result.run.status));
  }
});

test('trigger any and all modes combine all filters before a label', async () => {
  const other = { id: 'another', data: { ...filter.data, config: { ...filter.data.config, value: 'Documentation' } } };
  for (const [matchMode, status] of [['all','skipped'], ['any','completed'], ['unsupported','skipped']]) {
    const first = { ...trigger, data: { ...trigger.data, config: { matchMode } } };
    const workflow = { ...saved, elements: path(first, other, filter, action) };
    const result = await deliver({ workflow });
    assert.equal(result.run.status, status);
    assert.equal(result.requests.length, status === 'completed' ? 1 : 0);
  }
});

test('multi-rule policy rejects ambiguous targets, unknown options and wrong token references', () => {
  const rule = { id: 'abc', ownerId: 'owner', repo: 'sample/project', repoId: 37,
    tokenEnv: 'LABEL_TOKEN', labels: ['triage'], actors: [1] };
  const settings = { WEBHOOK_SECRET: 'test', LABEL_TOKEN: 'test-token' };
  const read = rows => workflowRules({ ...settings, WORKFLOW_RULES: JSON.stringify(rows) });
  assert.equal(read([rule]).length, 1);
  assert.throws(() => read([rule, rule]));
  assert.throws(() => workflowRules({ ...env, WORKFLOW_RULES: '[]' }));
  for (const patch of [{ ownerId: '' }, { wrong: 'field' }, { tokenEnv: 'MISSING' },
    { labels: ['one','ONE'] }, { labels: [] }, { repo: 'unsafe/..' }, { actors: ['5'] }, { ai: true }]) {
    assert.throws(() => read([{ ...rule, ...patch }]));
  }
});

test('provider selection rejects unapproved protocols, leaked keys and invalid response modes', async () => {
  for (const AI_MATCH_BASE_URL of ['http://example.test/v1', 'https://user:key@example.test/v1',
    'https://example.test?key=not-allowed', 'ftp://127.0.0.1', 'https://third-party.test/v1']) {
    assert.throws(() => labelConfig({ ...withAI, AI_MATCH_BASE_URL }));
  }
  assert.throws(() => labelConfig({ ...withAI, AI_MATCH_FORMAT: 'tool' }));
  assert.throws(() => labelConfig({ ...withAI, AI_MATCH_TIMEOUT_MS: '600000' }));
  const rule = labelConfig({ ...withAI, AI_MATCH_BASE_URL: 'https://third-party.test/v1/',
    AI_MATCH_API_KEY: 'custom-key', AI_MATCH_FORMAT: 'json_object' });
  const result = await deliver({ workflow: aiWorkflow, rule, reply: async () => aiResult('{"match":false}') });
  const [call] = result.requests;
  assert.equal(call.url, 'https://third-party.test/v1/chat/completions');
  assert.equal(call.options.headers.Authorization, 'Bearer custom-key');
  assert.deepEqual(JSON.parse(call.options.body).response_format, { type: 'json_object' });
  assert.equal(result.run.status, 'skipped');
});

test('GitHub must confirm every approved label', async () => {
  const rule = { ...config, labels: [config.label, 'second'] };
  const result = await deliver({ rule });
  assert.equal(result.run.status, 'failed');
  assert.deepEqual(JSON.parse(result.requests[0].options.body), { labels: rule.labels });
});
