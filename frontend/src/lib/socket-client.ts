import { io, Socket } from 'socket.io-client';

import { supabase } from './supabase-client';

const socket: Socket = io(import.meta.env.VITE_BACKEND_URL, { autoConnect: false });
let currentToken: string | undefined;

// A reconnect after a token refresh must use the new session.
const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => {
  const accessToken = session?.access_token;
  if (accessToken === currentToken) return;
  currentToken = accessToken;
  socket.disconnect();
  socket.auth = accessToken ? { accessToken } : {};
  if (accessToken) socket.connect();
});
if (import.meta.hot) import.meta.hot.dispose(() => {
  subscription.unsubscribe();
  socket.disconnect();
});

// Event types for type safety
export interface GitHubEvent {
  event: string;
  data: Record<string, unknown>;
  repository: string;
  timestamp: string;
}

export interface WorkflowExecutionEvent {
  workflowId: string;
  workflowName: string;
  event?: string;
  detail?: string;
  repository?: string;
  timestamp: string;
}

export interface WorkflowNodeEvent {
  workflowId: string;
  workflowName: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  status: 'processing' | 'completed';
  result?: {
    id: number | null;
    url: string | null;
    title: string | null;
  };
  timestamp: string;
}

export interface WorkflowErrorEvent {
  workflowId: string;
  workflowName: string;
  status: 'failed';
  error: string;
  timestamp: string;
}

// Connect to the socket server
socket.on('connect', () => {
  console.log('Connected to socket server');
});

socket.on('disconnect', () => {
  console.log('Disconnected from socket server');
});

// Export the socket instance and typed event listeners
export { socket };
