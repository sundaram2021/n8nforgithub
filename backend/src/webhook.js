import { createHmac, timingSafeEqual } from 'node:crypto';
import { hookSecret } from './registration.js';
import { digest } from './config.js';
import { eventInput } from './workflow.js';

function validSignature(body, signature, secret) {
  if (!secret || !Buffer.isBuffer(body) || typeof signature !== 'string' ||
      !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}

export function createWebhookHandler({ secret, config, rules = config ? [config] : [], room, queue }) {
  return async (req, res) => {
    const { userId, repositoryId } = req.params;
    if (!secret || !/^[a-zA-Z0-9_-]{1,128}$/.test(userId) ||
        (repositoryId && !/^[1-9][0-9]{0,15}$/.test(repositoryId))) {
      return res.status(401).send('Invalid callback');
    }
    const key = repositoryId ? hookSecret(secret, userId, repositoryId) : secret;
    if (!validSignature(req.body, req.headers['x-hub-signature-256'], key)) {
      return res.status(401).send('Invalid signature');
    }
    let payload;
    try {
      payload = JSON.parse(req.body.toString('utf8'));
    } catch {
      return res.status(400).send('Invalid JSON');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return res.status(400).send('Invalid payload');
    }
    const event = req.headers['x-github-event'];
    if (repositoryId && payload.repository?.id !== Number(repositoryId)) {
      return res.status(403).send('Unexpected repository');
    }
    const matches = [];
    for (const rule of rules) {
      const input = eventInput(event, payload, userId, rule);
      if (input) matches.push({ workflowId: rule.id, input });
    }
    const delivery = req.headers['x-github-delivery'];
    if (matches.length) {
      if (typeof delivery !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(delivery)) {
        return res.status(400).send('Invalid delivery ID');
      }
      let accepted;
      try {
        accepted = await queue.enqueue({ delivery, event, userId, matches, digest: digest(req.body) });
      } catch {
        return res.status(503).send('Cannot persist delivery');
      }
      if (!accepted) return res.status(200).send('Duplicate delivery');
    }
    room(userId).emit('github_event_received', {
      eventType: event, repository: payload.repository?.full_name, payload,
    });
    return matches.length ? res.status(202).send('Workflow queued') : res.status(200).send('Webhook received');
  };
}
