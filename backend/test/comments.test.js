import test from 'node:test';
import assert from 'node:assert/strict';
import { workflowRules } from '../src/config.js';
import { createQueue } from '../src/queue.js';
import { createExecutor } from '../src/execute.js';

const policy = { id: 'workflow', ownerId: 'owner', repo: 'sample/project', repoId: 4,
  tokenEnv: 'PROJECT_TOKEN', actors: [23], commentAuthorId: 87, comment: 'Thanks for your report.' };
const build = overrides => workflowRules({ WORKFLOW_RULES: JSON.stringify([{ ...policy, ...overrides }]),
  WEBHOOK_SECRET: 'test', PROJECT_TOKEN: 'dedicated-token' })[0];

function fixture(t, { provider, afterLookup, accountId = 87, pr = false } = {}) {
  const config = build();
  const event = pr ? 'pull_request' : 'issues';
  const graph = {
    id: config.id, user_id: config.ownerId, name: 'Thanks', trigger_event: event,
    repo_name: config.repo, is_notification_stopped: false, is_editing: false, elements: [
      { id: 'trigger', data: { type: 'trigger', templateId: event + '-trigger' } },
      { id: 'action', data: { type: 'action', templateId: pr ? 'add-pr-comment' : 'add-issue-comment',
        config: { comment: config.comment } } },
      { source: 'trigger', target: 'action' },
    ],
  };
  let now = Date.now();
  const writes = [], comments = [], calls = [];
  const request = async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer dedicated-token');
    assert.equal(options.redirect, 'error');
    calls.push(url);
    if (url === 'https://api.github.com/user') return Response.json({ id: accountId });
    if (options.method === 'GET') {
      afterLookup?.(graph);
      return Response.json(comments);
    }
    assert.equal(url, 'https://api.github.com/repos/sample/project/issues/17/comments');
    const comment = { id: 101, user: { id: config.commentAuthorId }, body: JSON.parse(options.body).body };
    writes.push(comment);
    if (provider) return provider(comment, comments, writes.length);
    comments.push(comment);
    return Response.json(comment);
  };
  const queue = createQueue({ path: ':memory:', config, now: () => now,
    execute: createExecutor({ room: () => ({ emit() {} }), loadWorkflow: async () => graph, request }) });
  t.after(() => queue.close());
  function send(id = 'one') {
    return queue.enqueue({ event, userId: config.ownerId, delivery: id, digest: id,
      matches: [{ workflowId: config.id, input: { number: 17, title: 'Untrusted content' } }] });
  }
  return { graph, calls, writes, send, tick: async () => {
    await queue.tick();
    now += 40_000;
    return queue.history(config.ownerId, config.id)[0];
  } };
}

test('comments need a dedicated rule, fixed text, numeric author and allowed actors', () => {
  for (const overrides of [{ commentAuthorId: 0 }, { comment: '' }, { comment: '@everyone' },
    { comment: '<!-- marker -->' }, { comment: 'a'.repeat(1001) }, { labels: ['bug'] }, { actors: [] }]) {
    assert.throws(() => build(overrides));
  }
  assert.notEqual(build().approval, build({ comment: 'Another response' }).approval);
});

test('PR comments use the approved message once across repeated events', async t => {
  const f = fixture(t, { pr: true });
  assert.equal(f.send(), 1);
  assert.equal(f.send(), 0);
  assert.equal((await f.tick()).status, 'completed');
  assert.match(f.writes[0].body, /^Thanks for your report\.\n\n<!-- workflow-receipt:[a-f0-9]{64} -->$/);
  assert.equal(f.send('another'), 1);
  assert.equal((await f.tick()).status, 'completed');
  assert.equal(f.writes.length, 1);
});

test('an edited or paused graph cannot post even during the comment scan', async t => {
  const changed = fixture(t);
  changed.graph.elements[1].data.config.comment = 'Unapproved';
  changed.send();
  assert.equal((await changed.tick()).status, 'skipped');
  assert.equal(changed.calls.length, 0);
  const paused = fixture(t, { afterLookup: graph => { graph.is_notification_stopped = true; } });
  paused.send();
  assert.equal((await paused.tick()).status, 'skipped');
  assert.equal(paused.writes.length, 0);
});

test('a lost acknowledgement is recovered by reading the marker without reposting', async t => {
  const f = fixture(t, { provider: (item, comments) => { comments.push(item); throw new Error('timeout'); } });
  f.send();
  assert.equal((await f.tick()).status, 'retrying');
  const found = await f.tick();
  assert.equal(found.status, 'completed');
  assert.equal(found.detail, 'GitHub confirmed the comment');
  assert.equal(f.writes.length, 1);
});

test('an ambiguous POST blocks blind retries even if another account copies the marker', async t => {
  const f = fixture(t, { provider: (item, comments) => {
    comments.push({ ...item, user: { id: 123 } });
    return new Response(null, { status: 503 });
  } });
  f.send();
  assert.equal((await f.tick()).status, 'retrying');
  assert.equal((await f.tick()).status, 'retrying');
  assert.equal((await f.tick()).status, 'failed');
  assert.equal(f.writes.length, 1);
});

test('an explicit rate-limit rejection releases its reservation for retry', async t => {
  const f = fixture(t, { provider: (item, _, n) =>
    n === 1 ? new Response(null, { status: 429 }) : Response.json(item) });
  f.send();
  assert.equal((await f.tick()).status, 'retrying');
  assert.equal((await f.tick()).status, 'completed');
  assert.equal(f.writes.length, 2);
});

test('a token for a different account cannot submit an acknowledgement', async t => {
  const f = fixture(t, { accountId: 2323 });
  f.send();
  assert.equal((await f.tick()).status, 'failed');
  assert.equal(f.writes.length, 0);
});
