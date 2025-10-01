import { Server } from 'socket.io';

export let io;

export function initSocket(server) {
  io = new Server(server, { 
    cors: { 
      origin: '*',
      methods: ['GET', 'POST']
    } 
  });
  io.on('connection', (socket) => {
    console.log('Client connected');
    socket.on('join', (userId) => socket.join(userId));
  });
}