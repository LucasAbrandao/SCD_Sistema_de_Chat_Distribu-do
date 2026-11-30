import type pg from 'pg';
import { checkExpiry, ApplicationError } from '../application/errors.js';

// A successful COMMIT can be durable even if the subsequent expiry guard fails.
// An uncertain COMMIT outcome must be recovered through the idempotency key.
export async function transaction<T>(
  pool: pg.Pool,
  exp: number,
  action: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  let deadlineBound = false;
  let committed = false;
  let released = false;
  try {
    checkExpiry(exp);
    await client.query('BEGIN');
    // Server-side limits cancel blocked statements before a connection can be reused.
    await client.query("SET LOCAL statement_timeout = '1800ms'; SET LOCAL lock_timeout = '1600ms'");
    checkExpiry(exp);
    const result = await action(client);
    checkExpiry(exp);
    // Bound COMMIT itself by the remaining JWT lifetime, including deferred triggers.
    const remaining = Math.min(1800, exp * 1000 - Date.now() - 10);
    if (remaining <= 0) throw new ApplicationError('UNAUTHENTICATED', 'Autenticação necessária.');
    deadlineBound = remaining < 1800;
    await client.query("SELECT set_config('statement_timeout', $1, true)", [
      String(Math.max(1, remaining)),
    ]);
    // Run deferred constraint triggers while the timeout is still active; PostgreSQL
    // does not reliably cancel them when they execute as part of COMMIT.
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    checkExpiry(exp);
    await client.query('COMMIT');
    committed = true;
    checkExpiry(exp);
    return result;
  } catch (error) {
    discard = true;
    if (/query read timeout/i.test(String((error as Error)?.message))) {
      // node-postgres may report its client timer while SQL is still running.
      // Destroy this connection instead of queueing a rollback or reusing it.
      client.release(true);
      released = true;
    } else if (!committed) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
    }
    if (deadlineBound && (error as { code?: string }).code === '57014') {
      const delay = exp * 1000 - Date.now();
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    }
    checkExpiry(exp);
    throw error;
  } finally {
    if (!released) client.release(discard);
  }
}
