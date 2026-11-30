import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { status } from '../services/chat/dist/transport/errors.js';
import { resolveUsers } from '../services/chat/dist/integration/auth-users.js';

for (const mode of ['headers', 'body'])
  test(`limite total de resolução inclui ${mode}`, async () => {
    const server = createServer((_req, res) => {
      if (mode === 'body') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.write('{');
      }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const start = performance.now();
    try {
      await assert.rejects(
        resolveUsers(`http://127.0.0.1:${server.address().port}`, 'token', [
          '00000000-0000-4000-8000-000000000000',
        ]),
        (e) => e.code === 'DEPENDENCY_UNAVAILABLE' && status(e.code) === 503,
      );
      const elapsed = performance.now() - start;
      assert.ok(elapsed >= 1900 && elapsed < 3000, `prazo observado ${elapsed}ms`);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
