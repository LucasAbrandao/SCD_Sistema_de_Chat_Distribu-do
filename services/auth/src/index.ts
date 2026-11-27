import pg from 'pg';
import { createApp } from './transport/app.js';
if (process.env.REGISTRATION_ENABLED !== undefined && !['true', 'false'].includes(process.env.REGISTRATION_ENABLED)) throw new Error('REGISTRATION_ENABLED deve ser true ou false.');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000, query_timeout: 2000 });
const server = createApp(pool, process.env.REGISTRATION_ENABLED === 'true').listen(3000, '0.0.0.0');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => { void pool.end().then(() => process.exit(0)); }));
