import express from 'express';
import bodyParser from 'body-parser';
import { registerWebhook } from './helper.js';
import crypto from 'crypto';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import { initSocket, io } from './socket.js';  // Import io here

dotenv.config();

const app = express();
const server = http.createServer(app);

// Initialize Socket.io (this sets up the single io instance)
initSocket(server);

// Middleware
app.use(bodyParser.json());
app.use(cors({ origin: '*', credentials: true }));

// Register webhook for a repo
app.post('/register-webhook', async (req, res) => {
  const { userId, owner, repo, token } = req.body;
  
  // Validate request body
  if (!userId || !owner || !repo) {
    return res.status(400).json({ 
      error: 'Missing required fields', 
      required: ['userId', 'owner', 'repo'] 
    });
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
  } catch (error) {
    console.error('Webhook registration error:', error);
    res.status(500).json({ 
      error: 'Failed to register webhook', 
      message: error.message 
    });
  }
});

app.post('/webhooks/:userId', async (req, res) => {
  const userId = req.params.userId;
  const event = req.headers['x-github-event']; // e.g., "issues", "pull_request"
  const signature = req.headers['x-hub-signature-256'];
  const payload = req.body;

  // Verify the webhook signature
  const secret = process.env.WEBHOOK_SECRET;
  const computedSig = `sha256=${crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(payload))
    .digest('hex')}`;

  if (signature !== computedSig) {
    console.error('Invalid webhook signature');
    return res.status(401).send('Invalid signature');
  }

  console.log(`Received ${event} event for user ${userId}:`, payload);

  // Emit the event to the specific user via Socket.IO (now using the correct io instance)
  io.to(userId).emit('github_event_received', {
    eventType: event,
    payload: payload,
  });
  console.log(`Emitted github_event_received to user ${userId}`);  // Add this for debugging

  res.status(200).send('Webhook received');
})

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));