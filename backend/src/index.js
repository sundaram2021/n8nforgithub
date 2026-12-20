import express from 'express';
import { getWorkflowById, registerWebhook, resolveUser } from './helper.js';
import { createWebhookHandler, labelConfig } from './webhook.js';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import { initSocket, io } from './socket.js';

dotenv.config();

const app = express();
const server = http.createServer(app);

// Initialize Socket.io (this sets up the single io instance)
initSocket(server, resolveUser);

// Middleware
app.use(cors({ origin: '*', credentials: true }));

// Register webhook for a repo
app.post('/register-webhook', express.json(), async (req, res) => {
  const { userId, owner, repo, token } = req.body ?? {};

  // Validate request body
  if (!userId || !owner || !repo || !token) {
    return res.status(400).json({
      error: 'Missing required fields',
      required: ['userId', 'owner', 'repo', 'token']
    });
  }

  const session = req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  const authenticatedId = await resolveUser(session);
  if (!authenticatedId || authenticatedId !== userId) {
    return res.status(401).json({ error: 'Sign in before registering a webhook' });
  }

  // Validate environment variables
  if (!process.env.BACKEND_URL) {
    return res.status(500).json({
      error: 'Server configuration error',
      message: 'BACKEND_URL environment variable is not set'
    });
  }

  if (!process.env.WEBHOOK_SECRET) {
    return res.status(500).json({
      error: 'Server configuration error',
      message: 'WEBHOOK_SECRET environment variable is not set'
    });
  }

  try {
    const result = await registerWebhook(userId, owner, repo, token);
    res.json({ message: 'Webhook registered successfully', data: result });
  } catch {
    res.status(500).json({ error: 'Failed to register webhook' });
  }
});

// GitHub signs the original bytes, including whitespace.
app.post('/webhooks/:userId',
  express.raw({ type: 'application/json', inflate: false, limit: '1mb' }),
  createWebhookHandler({
    secret: process.env.WEBHOOK_SECRET,
    config: labelConfig(process.env),
    loadWorkflow: getWorkflowById,
    room: userId => io.to(userId),
  }),
);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
