import 'dotenv/config';
import { once } from 'node:events';
import { supabaseServices } from './helper.js';
import { webhookRegistrar } from './registration.js';
import { serverSettings } from './settings.js';
import { createBackend } from './server.js';

const env = process.env;
const { host, port, supabaseUrl, backendUrl } = serverSettings(env);
const backend = createBackend({
  env,
  ...supabaseServices(supabaseUrl, env.SUPABASE_KEY),
  registerWebhook: webhookRegistrar({ backendUrl, secret: env.WEBHOOK_SECRET }),
});
try {
  await backend.queue?.ready();
  backend.server.listen(port, host);
  await once(backend.server, 'listening');
  backend.queue?.start();
  console.log(`Server running on port ${port}`);
} catch {
  await backend.close();
  throw new Error('Unable to start. Check the listen address, database connectivity and permissions.');
}

function stop() {
  // Wait for active requests, the queue and its storage to close. Socket.IO
  // heartbeat timers can outlive disconnected clients during a rolling restart.
  setTimeout(() => process.exit(1), 30000).unref();
  backend.close().then(() => process.exit(0), () => process.exit(1));
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
