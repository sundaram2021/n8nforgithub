import test from 'node:test';
import assert from 'node:assert/strict';
import { runExample, startDemo } from '../../backend/src/demo.js';
import { preview, examples } from '../src/components/worrkflow/demo.ts';
import { triageTemplate } from '../src/components/worrkflow/triage.ts';
import { once } from 'node:events';

test('browser examples agree with signed webhooks and replay handling in the local worker', async () => {
  for (const kind of Object.keys(examples)) {
    const { nodes, edges } = triageTemplate(kind);
    for (const match of [true, false]) {
      const input = { kind, title: match ? kind === 'any' ? 'Regression' : '[bug] Export' : 'Question',
        base: match ? 'main' : 'next', elements: [...nodes, ...edges] };
      const result = await runExample(input);
      assert.equal(result.replay, true);
      assert.equal(result.status, match ? 'completed' : 'skipped');
      assert.equal(preview(input).status, result.status);
      assert.equal(preview(input).receipt ?? null, result.receipt);
    }
  }
});

test('demo rejects cross-origin requests and never accepts arbitrary repository targets', async t => {
  const app = startDemo(0);
  t.after(() => app.close());
  await once(app, 'listening');
  const url = 'http://127.0.0.1:' + app.address().port + '/example';
  const post = (body, origin) => fetch(url, { method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', origin } });
  assert.equal((await post({}, 'https://example.com')).status, 403);
  assert.equal((await post({ kind: 'remote' }, new URL(url).origin)).status, 400);
});
