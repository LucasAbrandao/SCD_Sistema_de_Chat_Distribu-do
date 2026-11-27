// Controlled process only: production persistence and socket handler, with a test barrier after send commits.
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { createPublicKey } from 'node:crypto';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { Conversations } from '../services/chat/dist/persistence/conversations.js';
import {
  createIdentityVerifier,
  installSocketIdentity,
} from '../services/chat/dist/transport/identity.js';
const pool = new pg.Pool({ connectionString: process.env.R4_DATABASE_URL });
const observer = new pg.Pool({ connectionString: process.env.R4_DATABASE_URL });
const real = new Conversations(pool);
const wrapped = {
  send: async (...args) => {
    const result = await real.send(...args);
    const check = await observer.query('SELECT count(*)::int AS n FROM chat.messages WHERE id=$1', [
      result.message.id,
    ]);
    if (check.rows[0].n !== 1) throw Error('commit invisible');
    process.send({ committed: true });
    await new Promise(() => {});
    return result;
  },
};
const server = createServer();
const socket = new Server(server, { transports: ['websocket'] });
installSocketIdentity(
  socket,
  createIdentityVerifier(createPublicKey(readFileSync(process.env.R4_PUBLIC_KEY))),
  wrapped,
);
server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));
