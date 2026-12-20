import 'dotenv/config';
import { getWorkflowById, registerWebhook, resolveUser } from './helper.js';
import { createBackend } from './server.js';

const backend = createBackend({
  env: process.env, registerWebhook, resolveUser, loadWorkflow: getWorkflowById,
});
const port = Number(process.env.PORT || 5000);
backend.server.listen(port, () => {
  backend.queue?.start();
  console.log(`Server running on port ${port}`);
});
process.once('SIGTERM', () => backend.close());
process.once('SIGINT', () => backend.close());
