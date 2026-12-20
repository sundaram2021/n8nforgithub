import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { initSocket } from '../src/socket.js';

// Exercise a real Socket.IO polling handshake without installing a second client.
test('live preview requires an authenticated identity and ignores client-selected rooms', async t => {
  const server = createServer();
  const io = initSocket(server, async token => token === 'valid-session' ? 'owner' : null);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => io.close());
  const url = `http://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=polling`;
  async function connect(accessToken) {
    const open = await (await fetch(url)).text();
    const { sid } = JSON.parse(open.slice(1));
    const session = url + '&sid=' + sid;
    await fetch(session, { method: 'POST', body: '40' + JSON.stringify({ accessToken }) });
    const reply = await (await fetch(session, { signal: AbortSignal.timeout(2000) })).text();
    return { session, reply };
  }
  const denied = await connect('bad-session');
  assert.match(denied.reply, /^44/);
  assert.equal(io.sockets.sockets.size, 0);
  const valid = await connect('valid-session');
  assert.match(valid.reply, /^40/);
  const [client] = io.sockets.sockets.values();
  assert.ok(client.rooms.has('owner'));
  await fetch(valid.session, { method: 'POST', body: '42["join","other-user"]' });
  assert.equal(client.rooms.has('other-user'), false);
});
