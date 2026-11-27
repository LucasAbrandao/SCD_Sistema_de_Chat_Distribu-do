import { report } from './diagnostics.js';
import pg from 'pg';
import { createClient } from 'redis';
import { Server } from 'socket.io';
import type { ChatServer } from './transport/socket-types.js';
import { createAdapter } from '@socket.io/redis-adapter';
import { createServer } from 'node:http';
import type { Socket } from 'node:net';
import { hostname } from 'node:os';
import { createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Conversations } from './application/conversations.js';
import { createChatApp } from './transport/app.js';
import { createIdentityVerifier, installSocketIdentity } from './transport/identity.js';
import { containRedisPublication } from './transport/redis-publication.js';
const keyFile = readFileSync(process.env.JWT_PUBLIC_KEY_FILE ?? 'secrets/jwt-public.pem', 'utf8');
if (keyFile.includes('PRIVATE KEY')) throw new Error('Chat recebe somente chave pública.');
const verify = createIdentityVerifier(createPublicKey(keyFile));
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 2000,
  query_timeout: 2000,
});
// Idle connections can fail independently of a request when PostgreSQL stops.
pool.on('error', () => report('postgres:idle', 'DEPENDENCY_UNAVAILABLE'));
const pub = createClient({ url: process.env.REDIS_URL, socket: { connectTimeout: 2000 } });
const sub = pub.duplicate();
for (const client of [pub, sub])
  client.on('error', () => report('redis:idle', 'DEPENDENCY_UNAVAILABLE'));
await Promise.all([pub.connect(), sub.connect()]);
const conversations = new Conversations(pool);
let io: ChatServer;
let accepted = 0;
const app = createChatApp(
  verify,
  async () => {
    await pool.query('SELECT 1');
    if (!pub.isReady || !sub.isReady) throw new Error();
    await pub.ping();
  },
  conversations,
  process.env.AUTH_INTERNAL_URL ?? '',
  () => ({ instance: hostname(), current: io.of('/').sockets.size, accepted }),
);
const server = createServer(app);
const connections = new Set<Socket>();
server.on('connection', (socket) => {
  connections.add(socket);
  socket.once('close', () => connections.delete(socket));
});
io = new Server(server, { transports: ['websocket'], maxHttpBufferSize: 16384 });
io.adapter(createAdapter(containRedisPublication(pub), sub));
installSocketIdentity(io, verify, conversations, () => {
  accepted++;
});
server.listen(3000, '0.0.0.0');
let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const deadline = setTimeout(() => process.exit(1), 4000);
    const httpClosed = new Promise<void>((resolve) => server.close(() => resolve()));
    // Closing the transport allows clients to reconnect to another replica.
    io.engine.close();
    for (const client of [pub, sub]) if (client.isOpen) client.destroy();
    server.closeAllConnections();
    // Node's closeAllConnections excludes upgraded WebSocket connections.
    for (const connection of connections) connection.destroy();
    void Promise.all([httpClosed, pool.end()]).then(
      () => {
        clearTimeout(deadline);
        process.exit(0);
      },
      () => process.exit(1),
    );
  });
