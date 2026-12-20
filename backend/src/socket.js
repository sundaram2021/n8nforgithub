import { Server } from 'socket.io';

export let io;

// Only the verified Supabase identity selects the room.
export function initSocket(server, resolveUser) {
  io = new Server(server, { cors: { origin: '*', methods: ['GET', 'POST'] } });
  io.use(async (socket, next) => {
    try {
      const id = await resolveUser(socket.handshake.auth?.accessToken);
      if (!id) return next(new Error('Sign in to see live events'));
      socket.data.userId = id;
      next();
    } catch {
      next(new Error('Cannot verify session'));
    }
  });
  io.on('connection', socket => socket.join(socket.data.userId));
  return io;
}
