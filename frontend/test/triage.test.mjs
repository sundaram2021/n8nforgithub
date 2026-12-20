import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTriage, triageTemplate } from '../src/components/worrkflow/triage.ts';
import { compile } from '../../backend/src/workflow.js';

function elements(kind) {
  const { nodes, edges } = triageTemplate(kind);
  return [...nodes, ...edges];
}

test('all editor templates compile under the approved server policy', () => {
  for (const kind of ['issues', 'pull_request', 'ai', 'any', 'comment']) {
    const graph = elements(kind);
    assert.equal(checkTriage(graph), undefined);
    const event = kind === 'pull_request' ? kind : 'issues';
    const config = { id: 'w', repo: 'owner/test', instruction: 'Does the report contain reproducible steps?' };
    if (kind === 'comment') config.comment = graph[2].data.config.comment;
    const plan = compile({
      id: 'w', user_id: 'u', trigger_event: event, repo_name: config.repo,
      is_notification_stopped: false, is_editing: false, elements: graph.reverse(),
    }, { event, userId: 'u', input: { private: false } }, config);
    assert.equal(plan.mode, kind === 'any' ? 'any' : 'all');
    assert.deepEqual(plan.steps.map(n => n.data.type),
      kind === 'any' ? ['condition', 'condition', 'action'] :
      kind === 'ai' ? ['condition', 'agent', 'action'] : ['condition', 'action']);
  }
});

test('the any template matches either term and rejects invalid combinations', () => {
  const graph = elements('any');
  assert.deepEqual(graph.slice(1, 3).map(n => n.data.config.value), ['bug', 'regression']);
  graph[0].data.config.matchMode = 'first';
  assert.ok(checkTriage(graph));
  graph[0].data.config.matchMode = 'all';
  assert.equal(checkTriage(graph), undefined);
  graph[1].data.config.operator = 'unknown';
  assert.ok(checkTriage(graph));
});

test('missing links, cycles and incompatible actions block a triage save', () => {
  const graph = elements('ai');
  assert.ok(checkTriage(graph.slice(0, -1)));
  const target = graph.at(-1).target;
  graph.at(-1).target = graph[0].id;
  assert.ok(checkTriage(graph));
  graph.at(-1).target = target;
  graph[3].data.templateId = 'close-issue';
  assert.ok(checkTriage(graph));
});

test('conditions and agent instructions require values in the allowed ranges', () => {
  const graph = elements('ai');
  const condition = graph[1].data.config;
  condition.field = 'base';
  assert.ok(checkTriage(graph));
  condition.field = 'title';
  for (const invalid of ['', ' ', 'x'.repeat(201)]) {
    condition.value = invalid;
    assert.ok(checkTriage(graph));
  }
  condition.value = 'bug';
  for (const invalid of ['', ' ', 'x'.repeat(501)]) {
    graph[2].data.config.instruction = invalid;
    assert.ok(checkTriage(graph));
  }
});

test('manual graphs keep their existing save behavior', () => {
  assert.equal(checkTriage([{ id: 'n', data: { type: 'action', templateId: 'close-issue' } }]), undefined);
});
