import { Server } from 'socket.io';
import { originPolicy } from './settings.js';

// Only the verified Supabase identity selects the room.
export function initSocket(server, resolveUser, allowed = originPolicy({})) {
  const io = new Server(server, {
    cors: { origin: (origin, done) => done(null, allowed(origin)), methods: ['GET', 'POST'] },
    allowRequest: (request, done) => done(null, allowed(request.headers.origin)),
    maxHttpBufferSize: 16384,
    connectTimeout: 10000,
  });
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
  io.on('connection', socket => {
    socket.join(socket.data.userId);
    // A tab can stay open past token revocation. Periodically validate the
    // original credential, even when the browser misses a refresh event.
    const timer = setInterval(async () => {
      try {
        const id = await resolveUser(socket.handshake.auth.accessToken);
        if (id !== socket.data.userId) socket.disconnect(true);
      } catch {
        socket.disconnect(true);
      }
    }, 60000);
    timer.unref();
    socket.once('disconnect', () => clearInterval(timer));
  });
  return io;
}
