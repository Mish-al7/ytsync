// One process serves both the Next.js app and the Socket.IO server.
import { createServer } from 'node:http';
import next from 'next';
import { Server } from 'socket.io';
import { setupRooms } from './server/rooms.mjs';

const dev = !process.argv.includes('--prod');
const port = Number(process.env.PORT) || 3000;

const app = next({ dev });
const handle = app.getRequestHandler();
await app.prepare();

const httpServer = createServer((req, res) => handle(req, res));
const io = new Server(httpServer, { maxHttpBufferSize: 100_000 });
setupRooms(io);

httpServer.listen(port, () => {
  console.log(`> Ready on http://localhost:${port} (${dev ? 'dev' : 'production'})`);
});
