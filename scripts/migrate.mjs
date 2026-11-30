import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

// One session lock serializes all migration processes, including concurrent replicas.
export async function migrate(pool, root = new URL('../services/', import.meta.url)) {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(193589361, 1)');
    await client.query(`CREATE TABLE IF NOT EXISTS public.scd_migrations (
      service text NOT NULL, version text NOT NULL, checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(service, version))`);
    for (const service of ['auth', 'chat']) {
      const directory = new URL(`${service}/migrations/`, root);
      const names = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
      if (
        names.some((name) => !/^\d{3}_[a-z0-9_]+\.sql$/.test(name)) ||
        new Set(names.map((n) => n.slice(0, 3))).size !== names.length
      ) {
        throw new Error('Invalid migration filenames');
      }
      const applied = await client.query(
        'SELECT version, checksum FROM public.scd_migrations WHERE service=$1 ORDER BY version',
        [service],
      );
      if (applied.rows.some((row) => !names.includes(row.version)))
        throw new Error('Missing applied migration');
      for (const name of names) {
        const sql = await readFile(new URL(name, directory), 'utf8');
        const checksum = createHash('sha256').update(sql).digest('hex');
        const existing = applied.rows.find((row) => row.version === name);
        if (existing) {
          if (existing.checksum !== checksum) throw new Error('Applied migration changed');
          continue;
        }
        if (applied.rows.some((row) => row.version > name))
          throw new Error('Out-of-order migration');
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query(
            'INSERT INTO public.scd_migrations(service,version,checksum) VALUES ($1,$2,$3)',
            [service, name, checksum],
          );
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(193589361, 1)').catch(() => {});
    client.release();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  try {
    await migrate(pool);
    console.log('Migrações aplicadas.');
  } catch {
    console.error('Migração falhou; consulte versões/compatibilidade antes de reiniciar.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
