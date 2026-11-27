import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { io } from 'socket.io-client';
const base = process.env.BASE_URL,
  project = process.env.COMPOSE_PROJECT_NAME,
  override = process.env.COMPOSE_OVERRIDE;
const compose = (...args) =>
  execFileSync(
    'docker',
    [
      'compose',
      '--env-file',
      '/dev/null',
      '-p',
      project,
      '-f',
      'compose.yaml',
      '-f',
      override,
      ...args,
    ],
    { stdio: 'pipe' },
  ).toString();
async function readyChats() {
  for (const service of ['chat-1', 'chat-2']) {
    const port = compose('port', service, '3000').trim().split(':').at(-1);
    let ok = false;
    for (let n = 0; n < 60; n++) {
      try {
        if ((await fetch(`http://127.0.0.1:${port}/health/ready`)).ok) {
          ok = true;
          break;
        }
      } catch {
        /* Failure is handled by the surrounding retry or cleanup. */
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    assert.ok(ok, `${service} não ficou pronta`);
  }
}
await readyChats();
const accounts = Array.from({ length: 4 }, () => ({
  username: 'group_' + randomUUID().replaceAll('-', '').slice(0, 20),
  password: randomUUID(),
}));
const post = (path, data, token) =>
  fetch(base + path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(data),
  });
const get = async (path, token) =>
  fetch(base + path, { headers: { authorization: `Bearer ${token}` } });
for (const a of accounts) assert.equal((await post('/api/auth/register', a)).status, 201);
let sessions = await Promise.all(
  accounts.map(async (a) => {
    const r = await post('/api/auth/login', a);
    assert.equal(r.status, 200);
    return r.json();
  }),
);
const artifacts = process.env.WEB_GROUP_ARTIFACTS || 'docs/evidencias/r3-i2';
const browser = await chromium.launch(),
  contexts = [];
let outsider;
try {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 320, height: 800 },
    { width: 800, height: 800 },
    { width: 800, height: 800 },
  ])
    contexts.push(await browser.newContext({ viewport }));
  const pages = await Promise.all(contexts.map((c) => c.newPage()));
  let drop = false;
  const frames = [];
  await pages[0].routeWebSocket('**/socket.io/**', (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((data) => {
      if (typeof data === 'string' && data.includes('message:send')) frames.push(data);
      server.send(data);
    });
    server.onMessage((data) => {
      if (
        drop &&
        typeof data === 'string' &&
        (data.startsWith('43') || data.includes('message:new'))
      )
        return;
      socket.send(data);
    });
  });
  async function login(page, i) {
    await page.goto(base);
    await page.getByLabel('Usuário', { exact: true }).fill(accounts[i].username);
    await page.getByLabel('Senha', { exact: true }).fill(accounts[i].password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Conexão autenticada' }).waitFor();
  }
  await Promise.all(pages.map(login));
  const [a, b, c, d] = pages;
  await a.getByRole('button', { name: 'Criar grupo', exact: true }).click();
  await a.getByRole('button', { name: 'Criar grupo', exact: true }).last().click();
  await a.getByRole('alert').filter({ hasText: 'nome válido' }).waitFor();
  await a.getByLabel('Nome do grupo').fill('Grupo 🌍');
  for (const i of [1, 2]) {
    await a.getByLabel('Buscar participantes').fill(accounts[i].username);
    await a.getByRole('button', { name: 'Buscar', exact: true }).click();
    await a.getByRole('button', { name: new RegExp(accounts[i].username + ' Adicionar') }).click();
  }
  await a.getByRole('button', { name: new RegExp(accounts[2].username + ' Remover') }).click();
  await a.getByRole('button', { name: new RegExp(accounts[2].username + ' Adicionar') }).click();
  await a.route(
    '**/api/chat/conversations',
    (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 503, body: '{}' })
        : route.continue(),
    { times: 1 },
  );
  await a.getByRole('button', { name: 'Criar grupo', exact: true }).last().click();
  await a.getByRole('alert').filter({ hasText: 'Não foi possível criar' }).waitFor();
  assert.equal(await a.getByLabel('Nome do grupo').inputValue(), 'Grupo 🌍');
  mkdirSync(artifacts, { recursive: true });
  await a.screenshot({ path: artifacts + '/criacao-desktop.png', fullPage: true });
  await a.getByRole('button', { name: 'Criar grupo', exact: true }).last().click();
  await a.getByRole('heading', { name: 'Grupo 🌍' }).waitFor();
  for (const page of [b, c]) {
    await page.getByRole('button', { name: 'Grupo 🌍 Grupo →' }).click({ timeout: 15000 });
    await page.getByRole('heading', { name: 'Grupo 🌍' }).waitFor();
  }
  for (const [i, page] of [a, b, c].entries()) {
    await page.getByLabel('Mensagem').fill(`Mensagem ${i} 🌱`);
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    for (const p of [a, b, c]) await p.getByText(`Mensagem ${i} 🌱`, { exact: true }).waitFor();
  }
  const list = await (
      await get('/api/chat/conversations?limit=100', sessions[0].accessToken)
    ).json(),
    group = list.items.find((x) => x.name === 'Grupo 🌍');
  assert.ok(group);
  assert.equal(group.participantIds.length, 3);
  let release;
  const gate = new Promise((r) => (release = r));
  await a.route('**/api/chat/conversations/*/messages?*', async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  drop = true;
  await a.getByLabel('Mensagem').fill('Retry grupo');
  await a.getByRole('button', { name: 'Enviar', exact: true }).click();
  await a.getByText('Confirmação não recebida. Tente novamente.').waitFor({ timeout: 10000 });
  drop = false;
  await a.getByRole('button', { name: 'Tentar novamente' }).click();
  await a.getByText('Retry grupo', { exact: true }).waitFor();
  release();
  await a.unroute('**/api/chat/conversations/*/messages?*');
  const retries = frames
    .filter((x) => x.includes('Retry grupo'))
    .map((x) => JSON.parse(x.slice(x.indexOf('[')))[1]);
  assert.equal(retries.length, 2);
  assert.deepEqual(retries[0], retries[1]);
  outsider = io(base, { transports: ['websocket'], auth: { token: sessions[3].accessToken } });
  await new Promise((resolve, reject) => {
    outsider.once('connect', resolve);
    outsider.once('connect_error', reject);
  });
  let leak = false;
  outsider.on('message:new', (m) => {
    if (m.conversationId === group.id) leak = true;
  });
  const denied = await new Promise((resolve) =>
    outsider.emit(
      'message:send',
      { conversationId: group.id, clientMessageId: randomUUID(), content: 'externo' },
      resolve,
    ),
  );
  assert.equal(denied.error.code, 'FORBIDDEN');
  await b.getByLabel('Mensagem').fill('Sem vazamento');
  await b.getByRole('button', { name: 'Enviar', exact: true }).click();
  await a.getByText('Sem vazamento').waitFor();
  assert.equal(leak, false);
  outsider.disconnect();
  const before = await (
    await get(`/api/chat/conversations/${group.id}/messages?limit=100`, sessions[0].accessToken)
  ).json();
  assert.equal(before.items.length, 5);
  assert.equal(before.items.filter((m) => m.content === 'Retry grupo').length, 1);
  for (const s of sessions.slice(0, 3))
    assert.deepEqual(
      await (
        await get(`/api/chat/conversations/${group.id}/messages?limit=100`, s.accessToken)
      ).json(),
      before,
    );
  assert.equal(
    (await get(`/api/chat/conversations/${group.id}/messages`, sessions[3].accessToken)).status,
    403,
  );
  assert.equal(
    (await (await get('/api/chat/conversations', sessions[3].accessToken)).json()).items.some(
      (x) => x.id === group.id,
    ),
    false,
  );
  assert.equal(await d.getByRole('button', { name: 'Grupo 🌍 Grupo →' }).count(), 0);
  await a.getByLabel('Nova conversa: buscar usuário').fill(accounts[1].username);
  await a.getByRole('button', { name: 'Buscar', exact: true }).click();
  await a.getByRole('button', { name: new RegExp(accounts[1].username + ' Conversar') }).click();
  await a.getByRole('heading', { name: accounts[1].username, exact: true }).waitFor();
  await a.getByLabel('Mensagem').fill('Privada ainda funciona');
  await a.getByRole('button', { name: 'Enviar', exact: true }).click();
  await a.getByText('Privada ainda funciona').waitFor();
  await a.getByRole('button', { name: 'Grupo 🌍 Grupo →' }).click();
  await b.getByRole('button', { name: '← Conversas' }).click();
  await b.getByRole('button', { name: 'Criar grupo', exact: true }).click();
  await b.getByLabel('Nome do grupo').fill('Grupo longo '.repeat(8));
  await b.screenshot({ path: artifacts + '/criacao-320.png', fullPage: true });
  await b.getByLabel('Nome do grupo').fill('😀'.repeat(100));
  await b.getByLabel('Buscar participantes').fill(accounts[0].username);
  await b.getByRole('button', { name: 'Buscar', exact: true }).click();
  await b.getByRole('button', { name: new RegExp(accounts[0].username + ' Adicionar') }).click();
  await b.getByRole('button', { name: 'Criar grupo', exact: true }).last().click();
  await b.getByRole('heading', { name: '😀'.repeat(100) }).waitFor();
  assert.equal(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await b.screenshot({ path: artifacts + '/grupo-longo-320.png', fullPage: true });
  await b.getByRole('button', { name: '← Conversas' }).click();
  await b.getByRole('button', { name: 'Grupo 🌍 Grupo →' }).click();
  for (const page of [a, b])
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
  await a.screenshot({ path: artifacts + '/grupo-desktop.png', fullPage: true });
  await b.screenshot({ path: artifacts + '/grupo-320.png', fullPage: true });
  compose('restart', 'postgres', 'chat-1', 'chat-2');
  compose('up', '-d', '--wait', '--wait-timeout', '180');
  await readyChats();
  sessions = await Promise.all(
    accounts.map(async (x) => (await post('/api/auth/login', x)).json()),
  );
  assert.deepEqual(
    (
      await (await get('/api/chat/conversations?limit=100', sessions[0].accessToken)).json()
    ).items.find((x) => x.id === group.id),
    group,
  );
  assert.deepEqual(
    await (
      await get(`/api/chat/conversations/${group.id}/messages?limit=100`, sessions[0].accessToken)
    ).json(),
    before,
  );
  await Promise.all(pages.slice(0, 3).map(login));
  for (const page of pages.slice(0, 3)) {
    await page.getByRole('button', { name: 'Grupo 🌍 Grupo →' }).click();
    for (const m of before.items) await page.getByText(m.content, { exact: true }).waitFor();
  }
  await a.getByLabel('Mensagem').fill('Após reinício');
  await a.getByRole('button', { name: 'Enviar', exact: true }).click();
  await b.getByText('Após reinício').waitFor();
  console.log('OK grupo UI, três remetentes, externo HTTP, restart planejado e histórico.');
} finally {
  outsider?.disconnect();
  await Promise.all(contexts.map((c) => c.close()));
  await browser.close();
}
