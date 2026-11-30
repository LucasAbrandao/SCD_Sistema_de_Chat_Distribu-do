import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from '@playwright/test';
import { io } from 'socket.io-client';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const base = process.env.BASE_URL;
const artifacts = process.env.WEB_CHAT_ARTIFACTS || 'docs/evidencias/r2-i3';
if (!base || !process.env.COMPOSE_PROJECT_NAME || process.env.COMPOSE_PROJECT_NAME === 'scd')
  throw new Error('Ambiente isolado obrigatório.');
const accounts = Array.from({ length: 3 }, () => ({
  username: 'ui_' + randomUUID().replaceAll('-', '').slice(0, 20),
  password: randomUUID(),
}));
const post = async (url, data, token) =>
  fetch(base + url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(data),
  });
for (const account of accounts)
  assert.equal((await post('/api/auth/register', account)).status, 201);
const sessions = await Promise.all(
  accounts.map(async (account) => {
    const r = await post('/api/auth/login', account);
    assert.equal(r.status, 200);
    return r.json();
  }),
);
const browser = await chromium.launch();
const contexts = [];
try {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 320, height: 800 },
    { width: 800, height: 800 },
  ])
    contexts.push(await browser.newContext({ viewport }));
  const [a, b, c] = await Promise.all(contexts.map((x) => x.newPage()));
  let dropAck = false;
  const frames = [];
  await a.routeWebSocket('**/socket.io/**', (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((data) => {
      if (typeof data === 'string' && data.includes('message:send')) frames.push(data);
      server.send(data);
    });
    server.onMessage((data) => {
      if (
        dropAck &&
        typeof data === 'string' &&
        (data.startsWith('43') || data.includes('message:new'))
      )
        return;
      socket.send(data);
    });
  });
  let bSocket;
  await b.routeWebSocket('**/socket.io/**', (socket) => {
    bSocket = socket;
    socket.connectToServer();
  });
  for (const [index, page] of [a, b, c].entries()) {
    await page.goto(base);
    await page.getByLabel('Usuário', { exact: true }).fill(accounts[index].username);
    await page.getByLabel('Senha', { exact: true }).fill(accounts[index].password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Conexão autenticada' }).waitFor();
  }
  await a.getByLabel('Nova conversa: buscar usuário').fill(accounts[1].username);
  await a.getByRole('button', { name: 'Buscar' }).click();
  await a.getByRole('button', { name: new RegExp(accounts[1].username + ' Conversar') }).click();
  await a.getByLabel('Mensagem').fill('Olá 🌍\n' + 'palavra'.repeat(70));
  await a.getByRole('button', { name: 'Enviar', exact: true }).click();
  await a.getByText('Persistida', { exact: true }).first().waitFor();
  await b
    .getByRole('button', { name: new RegExp(accounts[0].username) })
    .first()
    .click({ timeout: 12000 });
  await b.getByText(/Olá 🌍/).waitFor();
  await b.getByLabel('Mensagem').fill('Resposta da segunda conta');
  await b.getByRole('button', { name: 'Enviar', exact: true }).click();
  await a.getByText('Resposta da segunda conta').waitFor();
  assert.equal(await c.getByRole('button', { name: new RegExp(accounts[0].username) }).count(), 0);
  const listed = await (
    await fetch(base + '/api/chat/conversations?limit=100', {
      headers: { authorization: `Bearer ${sessions[0].accessToken}` },
    })
  ).json();
  const id = listed.items[0].id;
  assert.equal(
    (
      await fetch(base + `/api/chat/conversations/${id}/messages`, {
        headers: { authorization: `Bearer ${sessions[2].accessToken}` },
      })
    ).status,
    403,
  );
  let releasePoll;
  const pollGate = new Promise((resolve) => (releasePoll = resolve));
  await a.route('**/api/chat/conversations/*/messages?*', async (route) => {
    await pollGate;
    await route.continue().catch(() => {});
  });
  dropAck = true;
  await a.getByLabel('Mensagem').fill('Ack perdido');
  await a.getByRole('button', { name: 'Enviar', exact: true }).click();
  await a.getByText('Confirmação não recebida. Tente novamente.').waitFor({ timeout: 10000 });
  dropAck = false;
  await a.getByRole('button', { name: 'Tentar novamente' }).click();
  await a.getByText('Ack perdido', { exact: true }).waitFor();
  await a.waitForFunction(() =>
    [...document.querySelectorAll('article.message')].some(
      (x) => x.textContent.includes('Ack perdido') && x.textContent.includes('Persistida'),
    ),
  );
  releasePoll();
  await a.unroute('**/api/chat/conversations/*/messages?*');
  const attempts = frames
    .filter((frame) => frame.includes('Ack perdido'))
    .map((frame) => JSON.parse(frame.slice(frame.indexOf('[')))[1]);
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[0], attempts[1]);
  const retrySocket = io(base, {
    transports: ['websocket'],
    auth: { token: sessions[0].accessToken },
  });
  await new Promise((resolve, reject) => {
    retrySocket.once('connect', resolve);
    retrySocket.once('connect_error', reject);
  });
  const conflict = await new Promise((resolve) =>
    retrySocket.emit('message:send', { ...attempts[0], content: 'conteúdo incompatível' }, resolve),
  );
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, 'CONFLICT');
  retrySocket.disconnect();
  const persisted = await (
    await fetch(base + `/api/chat/conversations/${id}/messages?limit=100`, {
      headers: { authorization: `Bearer ${sessions[0].accessToken}` },
    })
  ).json();
  assert.equal(persisted.items.filter((m) => m.content === 'Ack perdido').length, 1);
  const third = io(base, { transports: ['websocket'], auth: { token: sessions[2].accessToken } });
  await new Promise((resolve, reject) => {
    third.once('connect', resolve);
    third.once('connect_error', reject);
  });
  let leaked = false;
  third.on('message:new', () => {
    leaked = true;
  });
  const denied = await new Promise((resolve) =>
    third.emit(
      'message:send',
      { conversationId: id, clientMessageId: randomUUID(), content: 'não autorizado' },
      resolve,
    ),
  );
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'FORBIDDEN');
  await b.context().setOffline(true);
  bSocket.close();
  await b
    .getByRole('status', { includeHidden: true })
    .filter({ hasText: 'Reconectando' })
    .waitFor({ state: 'attached' });
  await b.getByLabel('Mensagem').fill('não enviado offline');
  assert.equal(await b.getByRole('button', { name: 'Enviar', exact: true }).isDisabled(), true);
  await a.getByLabel('Mensagem').fill('Nova mensagem privada');
  await a.getByRole('button', { name: 'Enviar', exact: true }).click();
  await b.context().setOffline(false);
  await b.getByText('Nova mensagem privada').waitFor({ timeout: 20000 });
  assert.equal(leaked, false);
  third.disconnect();
  for (const page of [a, b])
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
  mkdirSync(artifacts, { recursive: true });
  await a.screenshot({ path: artifacts + '/desktop.png' });
  await b.screenshot({ path: artifacts + '/mobile-320.png', fullPage: true });
  await a.reload();
  await a.getByRole('heading', { name: 'Entre na sua conta' }).waitFor();
  await a.getByLabel('Usuário', { exact: true }).fill(accounts[0].username);
  await a.getByLabel('Senha', { exact: true }).fill(accounts[0].password);
  await a.getByRole('button', { name: 'Entrar', exact: true }).click();
  await a
    .getByRole('button', { name: new RegExp(accounts[1].username) })
    .first()
    .click();
  await a.getByText('Resposta da segunda conta').waitFor();
  // Preserve the exact records across a planned restart of PostgreSQL and both Chat replicas.
  const before = (
    await (
      await fetch(base + `/api/chat/conversations/${id}/messages?limit=100`, {
        headers: { authorization: `Bearer ${sessions[0].accessToken}` },
      })
    ).json()
  ).items;
  assert.equal(before.length, 4);
  assert.equal(
    (
      await (
        await fetch(base + '/api/chat/conversations?limit=100', {
          headers: { authorization: `Bearer ${sessions[2].accessToken}` },
        })
      ).json()
    ).items.some((x) => x.id === id),
    false,
  );
  execFileSync('docker', ['compose', 'restart', 'postgres', 'chat-1', 'chat-2'], { stdio: 'pipe' });
  execFileSync('docker', ['compose', 'up', '-d', '--wait', '--wait-timeout', '180'], {
    stdio: 'pipe',
  });
  execFileSync('docker', ['compose', 'run', '--rm', 'migrate'], { stdio: 'pipe' });
  for (let i = 0; i < 3; i++) {
    const r = await post('/api/auth/login', accounts[i]);
    assert.equal(r.status, 200);
    sessions[i] = await r.json();
  }
  const afterResponse = await fetch(base + `/api/chat/conversations/${id}/messages?limit=100`, {
    headers: { authorization: `Bearer ${sessions[0].accessToken}` },
  });
  assert.equal(afterResponse.status, 200);
  assert.deepEqual((await afterResponse.json()).items, before);
  for (const [index, page] of [a, b].entries()) {
    await page.reload();
    await page.getByLabel('Usuário', { exact: true }).fill(accounts[index].username);
    await page.getByLabel('Senha', { exact: true }).fill(accounts[index].password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Conexão autenticada' }).waitFor();
    await page
      .getByRole('button', { name: new RegExp(accounts[1 - index].username) })
      .first()
      .click();
    for (const message of before) await page.getByText(message.content, { exact: true }).waitFor();
  }
  for (const [page, other, content] of [
    [a, b, 'Após restart 🌱'],
    [b, a, 'Resposta após restart 漢字'],
  ]) {
    await page.getByLabel('Mensagem').fill(content);
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await other.getByText(content, { exact: true }).waitFor();
  }
  const recovered = (
    await (
      await fetch(base + `/api/chat/conversations/${id}/messages?limit=100`, {
        headers: { authorization: `Bearer ${sessions[0].accessToken}` },
      })
    ).json()
  ).items;
  assert.deepEqual(recovered.slice(0, before.length), before);
  assert.deepEqual(
    recovered.slice(-2).map((x) => x.position),
    ['5', '6'],
  );
  console.log(
    'OK: PostgreSQL e duas Chat reiniciados, volume e registros íntegros; navegador e sequência retomados.',
  );
  // Isolated fixture exercises each public cursor across more than one 100-item page.
  const fixturePrefix = `fixture_${randomUUID().slice(0, 8)}_`;
  const fixtureUsers = Array.from({ length: 105 }, (_, i) => ({
    id: randomUUID(),
    username: `${fixturePrefix}${String(i).padStart(3, '0')}`,
  }));
  const me = sessions[0].user.id;
  const sql = [
    ...fixtureUsers.map(
      (u) =>
        `INSERT INTO auth.users(id,username,password_hash) VALUES ('${u.id}','${u.username}','fixture');`,
    ),
    ...fixtureUsers.flatMap((u) => {
      const conversation = randomUUID();
      const low = [me, u.id].sort()[0],
        high = [me, u.id].sort()[1];
      return [
        `INSERT INTO chat.conversations(id,type,private_low,private_high) VALUES ('${conversation}','private','${low}','${high}');`,
        `INSERT INTO chat.conversation_members(conversation_id,user_id) VALUES ('${conversation}','${me}'),('${conversation}','${u.id}');`,
      ];
    }),
    ...Array.from(
      { length: 105 },
      (_, i) =>
        `INSERT INTO chat.messages(id,conversation_id,sender_id,client_message_id,content,position) VALUES ('${randomUUID()}','${id}','${me}','${randomUUID()}','fixture message ${i}',${i + 7});`,
    ),
    `UPDATE chat.conversations SET next_position=112 WHERE id='${id}';`,
  ].join('\n');
  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'sh',
      '-c',
      'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
    ],
    { input: sql, stdio: ['pipe', 'ignore', 'pipe'] },
  );
  await a.reload();
  await a.getByLabel('Usuário', { exact: true }).fill(accounts[0].username);
  await a.getByLabel('Senha', { exact: true }).fill(accounts[0].password);
  await a.getByRole('button', { name: 'Entrar', exact: true }).click();
  let releaseHistory, historyRequested;
  const historyGate = new Promise((resolve) => (releaseHistory = resolve));
  const requestSeen = new Promise((resolve) => (historyRequested = resolve));
  await a.route(
    '**/api/chat/conversations/*/messages?*',
    async (route) => {
      historyRequested();
      await historyGate;
      await route.continue();
    },
    { times: 1 },
  );
  await a
    .getByRole('button', { name: new RegExp(accounts[1].username) })
    .first()
    .click();
  await requestSeen;
  await b.getByLabel('Mensagem').fill('Evento antes do histórico');
  await b.getByRole('button', { name: 'Enviar', exact: true }).click();
  await a.getByText('Evento antes do histórico').waitFor();
  releaseHistory();
  await a.getByText('fixture message 104', { exact: true }).waitFor();
  await a.waitForFunction(() => document.querySelectorAll('article.message').length === 112);
  assert.equal(await a.getByText('Evento antes do histórico', { exact: true }).count(), 1);
  await a.waitForFunction(
    () => document.querySelectorAll('.chat-list button.person').length === 106,
  );
  for (const u of fixtureUsers)
    assert.equal(await a.getByRole('button', { name: new RegExp(u.username) }).count(), 1);
  await a.getByLabel('Nova conversa: buscar usuário').fill(fixturePrefix);
  await a.getByRole('button', { name: 'Buscar' }).click();
  await a.waitForFunction(
    () => document.querySelectorAll('.chat-list button.person').length === 211,
  );
  for (const u of fixtureUsers)
    assert.equal(
      await a.getByRole('button', { name: new RegExp(u.username + ' Conversar') }).count(),
      1,
    );
  console.log(
    'OK: 105 usuários, conversas e mensagens atravessam páginas reais; evento alto durante histórico retido, sem duplicação; ack perdido e retry idempotente.',
  );
  console.log(
    'OK: conversa bidirecional, terceiro sem leitura/envio/evento, desconexão e recuperação, reload, histórico, desktop e 320px.',
  );
} finally {
  await Promise.all(contexts.map((c) => c.close()));
  await browser.close();
}
