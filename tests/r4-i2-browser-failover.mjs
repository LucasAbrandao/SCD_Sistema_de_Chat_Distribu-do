import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { io } from 'socket.io-client';
const args = [
  'compose',
  '--env-file',
  '/dev/null',
  '-p',
  process.env.COMPOSE_PROJECT_NAME,
  '-f',
  'compose.yaml',
  '-f',
  process.env.COMPOSE_OVERRIDE,
];
const dc = (...a) =>
  execFileSync('docker', [...args, ...a], { encoding: 'utf8', env: process.env, timeout: 30000 });
const base = process.env.BASE_URL,
  pause = (ms) => new Promise((r) => setTimeout(r, ms));
const request = (path, options = {}) =>
  fetch(base + path, { ...options, signal: AbortSignal.timeout(5000) });
const post = (path, body, token) =>
  request(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
const diagOne = async (s) => {
  const p = dc('port', s, '3000').trim().split(':').at(-1);
  return (
    await fetch(`http://127.0.0.1:${p}/diagnostics/sockets`, { signal: AbortSignal.timeout(4000) })
  ).json();
};
const diag = async () => Promise.all(['chat-1', 'chat-2'].map(diagOne));
const accounts = Array.from({ length: 2 }, () => ({
  username: `browser_${randomBytes(8).toString('hex')}`,
  password: randomBytes(24).toString('base64url'),
}));
const users = [];
for (const account of accounts) {
  assert.equal((await post('/api/auth/register', account)).status, 201);
  const response = await post('/api/auth/login', account);
  assert.equal(response.status, 200);
  users.push(await response.json());
}
const cr = await post(
  '/api/chat/conversations',
  { type: 'private', participantIds: users.map((x) => x.user.id) },
  users[0].accessToken,
);
assert.equal(cr.status, 201);
const privateId = (await cr.json()).id;
const gr = await post(
  '/api/chat/conversations',
  { type: 'group', name: 'Grupo failover', participantIds: users.map((x) => x.user.id) },
  users[0].accessToken,
);
assert.equal(gr.status, 201);
const groupId = (await gr.json()).id;
const browser = await chromium.launch();
const sockets = [];
const contexts = [];
try {
  for (let target = 0; target < 2; target++) {
    const cid = target === 0 ? privateId : groupId;
    let page,
      context,
      block = false,
      gate = false,
      holdReconnect = false,
      releaseReconnect,
      waitReconnect,
      releaseHistory,
      waitHistory;
    let pageCount = 0;
    const placements = [0, 0];
    for (let attempt = 0; attempt < 40; attempt++) {
      context = await browser.newContext();
      contexts.push(context);
      page = await context.newPage();
      await page.routeWebSocket('**/socket.io/**', async (ws) => {
        if (holdReconnect) await waitReconnect;
        const server = ws.connectToServer();
        ws.onMessage((data) => server.send(data));
        server.onMessage((data) => {
          if (block && typeof data === 'string' && data.includes('message:new')) return;
          ws.send(data);
        });
      });
      await page.route('**/api/chat/conversations/*/messages?*', async (route) => {
        pageCount++;
        if (gate) await waitHistory;
        await route.continue().catch(() => {});
      });
      if (attempt % 2)
        await request('/api/chat/conversations', {
          headers: { authorization: `Bearer ${users[0].accessToken}` },
        });
      const before = await diag();
      await page.goto(base);
      await page.getByLabel('Usuário', { exact: true }).fill(accounts[0].username);
      await page.getByLabel('Senha', { exact: true }).fill(accounts[0].password);
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      await page
        .getByRole('status')
        .filter({ hasText: 'Conexão autenticada' })
        .waitFor({ timeout: 10000 });
      const after = await diag();
      const n = after.findIndex(
        (x, i) => x.accepted === before[i].accepted + 1 && x.current === before[i].current + 1,
      );
      assert.notEqual(n, -1);
      placements[n]++;
      if (n === target) break;
      await context.close();
      page = null;
      await pause(100);
    }
    console.log(JSON.stringify({ target, placements }));
    assert.ok(page);
    await page
      .getByRole('button', {
        name: target === 0 ? new RegExp(accounts[1].username) : /Grupo failover/,
      })
      .first()
      .click({ timeout: 15000 });
    let sender;
    for (let i = 0; i < 16; i++) {
      const before = await diag();
      const candidate = io(base, {
        transports: ['websocket'],
        auth: { token: users[1].accessToken },
        reconnection: false,
      });
      sockets.push(candidate);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('sender timeout')), 10000);
        candidate.once('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        candidate.once('connect_error', reject);
      });
      const after = await diag();
      const n = after.findIndex(
        (x, j) => x.accepted === before[j].accepted + 1 && x.current === before[j].current + 1,
      );
      assert.notEqual(n, -1);
      if (n !== target) {
        sender = candidate;
        break;
      }
      candidate.close();
      await pause(100);
    }
    assert.ok(sender);
    const send = (content) =>
      new Promise((resolve, reject) =>
        sender
          .timeout(5000)
          .emit(
            'message:send',
            { conversationId: cid, clientMessageId: randomUUID(), content },
            (e, v) => (e ? reject(e) : resolve(v)),
          ),
      );
    const before = (await diag()).map(({ current, accepted }) => ({ current, accepted }));
    const httpStatuses = {};
    let networkErrors = 0;
    page.on('response', (r) => {
      if (r.url().includes('/api/chat/'))
        httpStatuses[r.status()] = (httpStatuses[r.status()] || 0) + 1;
    });
    page.on('requestfailed', (r) => {
      if (r.url().includes('/api/chat/')) networkErrors++;
    });
    const confirmed = [];
    gate = true;
    waitHistory = new Promise((resolve) => (releaseHistory = resolve));
    holdReconnect = true;
    waitReconnect = new Promise((resolve) => (releaseReconnect = resolve));
    block = true;
    try {
      const started = Date.now();
      dc('stop', `chat-${target + 1}`);
      await page
        .getByRole('status')
        .filter({ hasText: 'Reconectando' })
        .waitFor({ timeout: 15000 });
      const disconnectedMs = Date.now() - started;
      assert.equal(sender.connected, true);
      const survivor = await diagOne(`chat-${2 - target}`);
      const survivorBeforeReconnect = { current: survivor.current, accepted: survivor.accepted };
      for (let i = 0; i < 105; i++) {
        const r = await send(`fixture-${target}-${i}`);
        assert.equal(r.ok, true);
        confirmed.push(r.message);
      }
      holdReconnect = false;
      releaseReconnect();
      await page
        .getByRole('status')
        .filter({ hasText: 'Conexão autenticada' })
        .waitFor({ timeout: 20000 });
      const reconnectedMs = Date.now() - started;
      block = false;
      const last = await send(`last-${target}`);
      assert.equal(last.ok, true);
      await page.getByText(`last-${target}`, { exact: true }).waitFor({ timeout: 15000 });
      releaseHistory();
      gate = false;
      await page.getByText(`fixture-${target}-104`, { exact: true }).waitFor({ timeout: 30000 });
      for (let i = 0; i < 105; i++)
        assert.equal(await page.getByText(`fixture-${target}-${i}`, { exact: true }).count(), 1);
      assert.equal(await page.getByText(`last-${target}`, { exact: true }).count(), 1);
      assert.ok(pageCount >= 2);
      const actual = (await page.locator('article.message').allTextContents())
        .map((t) => t.match(new RegExp(`fixture-${target}-([0-9]+)`))?.[1])
        .filter((x) => x !== undefined)
        .map(Number);
      assert.deepEqual(
        actual,
        Array.from({ length: 105 }, (_, i) => i),
      );
      const recoveredMs = Date.now() - started;
      let cursor = '0',
        historyPages = 0;
      const allHistory = [];
      do {
        const h = await request(
          `/api/chat/conversations/${cid}/messages?after=${cursor}&limit=100`,
          { headers: { authorization: `Bearer ${users[0].accessToken}` } },
        );
        assert.equal(h.status, 200);
        const body = await h.json();
        historyPages++;
        allHistory.push(...body.items);
        cursor = body.nextCursor;
      } while (cursor !== null);
      for (const m of confirmed) {
        const matches = allHistory.filter((x) => x.id === m.id);
        assert.equal(matches.length, 1);
        assert.equal(matches[0].position, m.position);
      }
      assert.ok(historyPages >= 2);
      block = true;
      const finalContent = `poll-final-${target}`;
      assert.equal((await send(finalContent)).ok, true);
      await page.getByText(finalContent, { exact: true }).waitFor({ timeout: 14000 });
      assert.equal(await page.getByText(finalContent, { exact: true }).count(), 1);
      await page.getByRole('status').filter({ hasText: 'Conexão autenticada' }).waitFor();
      block = false;
      if (target === 0) {
        let listRequests = 0;
        await page.route('**/api/chat/conversations?*', async (route) => {
          listRequests++;
          await route.continue();
        });
        const group = await post(
          '/api/chat/conversations',
          { type: 'group', name: 'Focus fixture', participantIds: users.map((x) => x.user.id) },
          users[1].accessToken,
        );
        assert.equal(group.status, 201);
        const beforeFocus = listRequests;
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await page.getByRole('button', { name: /Focus fixture/ }).waitFor({ timeout: 4000 });
        assert.ok(listRequests > beforeFocus);
        await page.unroute('**/api/chat/conversations?*');
      }
      await page.getByLabel('Mensagem').fill(`ui-${target}`);
      await page.getByRole('button', { name: 'Enviar', exact: true }).click();
      await page
        .locator('article.message')
        .filter({ hasText: `ui-${target}` })
        .getByText('Persistida', { exact: true })
        .waitFor();
      const functionalMs = Date.now() - started;
      console.log(
        JSON.stringify({
          scenario: `browser chat-${target + 1}`,
          conversation: target === 0 ? 'private' : 'group',
          fixtures: 105,
          pagesRequested: pageCount,
          historyPages,
          recovered: 105,
          disconnectedMs,
          reconnectedMs,
          recoveredMs,
          functionalMs,
          diagnosticsBefore: before,
          survivorBeforeReconnect,
          httpStatuses,
          networkErrors,
        }),
      );
    } finally {
      if (gate) releaseHistory();
      if (holdReconnect) releaseReconnect();
      sender.close();
      await context.close();
      dc('start', `chat-${target + 1}`);
      for (let i = 0; i < 30; i++) {
        try {
          const d = await diag();
          console.log(
            JSON.stringify({
              scenario: `browser chat-${target + 1} restored`,
              diagnostics: d.map(({ current, accepted }) => ({ current, accepted })),
            }),
          );
          break;
        } catch {
          /* Failure is handled by the surrounding retry or cleanup. */
        }
        await pause(1000);
      }
      await pause(12000);
    }
  }
} finally {
  sockets.forEach((s) => s.close());
  for (const c of contexts) await c.close().catch(() => {});
  await browser.close();
}
