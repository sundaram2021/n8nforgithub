import { io, Socket } from 'socket.io-client';

// Create a socket connection to the backend
const socket: Socket = io(import.meta.env.VITE_BACKEND_URL);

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

// Helper function to join a user room
export const joinUserRoom = (userId: string) => {
  socket.emit('join', userId);
};