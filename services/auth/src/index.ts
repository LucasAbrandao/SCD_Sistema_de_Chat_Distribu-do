import { report } from './diagnostics.js';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { createPrivateKey } from 'node:crypto';
import { createAuthentication } from './application/authentication.js';
import { createApp } from './transport/app.js';
if (
  process.env.REGISTRATION_ENABLED !== undefined &&
  !['true', 'false'].includes(process.env.REGISTRATION_ENABLED)
)
  throw new Error('REGISTRATION_ENABLED deve ser true ou false.');
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 2000,
  query_timeout: 2000,
});
// Idle connections can fail independently of a request when PostgreSQL stops.
pool.on('error', () => report('postgres:idle', 'DEPENDENCY_UNAVAILABLE'));
const authentication = createAuthentication(
  createPrivateKey(readFileSync(process.env.JWT_PRIVATE_KEY_FILE ?? 'secrets/jwt-private.pem')),
);
const server = createApp(pool, process.env.REGISTRATION_ENABLED === 'true', authentication).listen(
  3000,
  '0.0.0.0',
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () =>
    server.close(() => {
      void pool.end().then(() => process.exit(0));
    }),
  );
