import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { createPrivateKey } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { SignJWT } from 'jose';
export async function verifyWeb(base, users, artifacts) {
  mkdirSync(artifacts, { recursive: true });
  const browser = await chromium.launch();
  const contexts = [];
  const context = async (viewport) => {
    const c = await browser.newContext({ viewport });
    contexts.push(c);
    return c;
  };
  const enter = async (page, credentials) => {
    await page.getByLabel('Usuário', { exact: true }).fill(credentials.username);
    await page.getByLabel('Senha', { exact: true }).fill(credentials.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  };
  const connected = async (page, user) => {
    await page.getByRole('heading', { name: `Olá, ${user.username}` }).waitFor();
    await page.getByRole('status').filter({ hasText: 'Conexão autenticada' }).waitFor();
  };
  try {
    const desktop = await context({ width: 1440, height: 1000 }),
      mobile = await context({ width: 390, height: 844 });
    const a = await desktop.newPage(),
      b = await mobile.newPage();
    await Promise.all([a.goto(base), b.goto(base)]);
    await a.screenshot({ path: artifacts + '/desktop-login.png', fullPage: true });
    await b.screenshot({ path: artifacts + '/mobile-login.png', fullPage: true });
    await enter(a, { username: users[0].username, password: 'incorrect fictional password' });
    await a.getByRole('alert').filter({ hasText: 'Usuário ou senha incorretos' }).waitFor();
    // Loading disables both inputs and the submit button until the real response arrives.
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    await a.route(
      '**/api/auth/login',
      async (route) => {
        await gate;
        await route.continue();
      },
      { times: 1 },
    );
    await enter(a, users[0]);
    assert.equal(await a.getByRole('button', { name: 'Entrando…' }).isDisabled(), true);
    assert.equal(await a.getByLabel('Usuário', { exact: true }).isDisabled(), true);
    release();
    await enter(b, users[1]);
    await Promise.all([connected(a, users[0]), connected(b, users[1])]);
    for (const page of [a, b]) {
      assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
      assert.equal(new URL(page.url()).search, '');
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    await a.screenshot({ path: artifacts + '/desktop-connected.png', fullPage: true });
    await b.screenshot({ path: artifacts + '/mobile-connected.png', fullPage: true });
    await a.reload();
    await a.getByRole('heading', { name: 'Entre na sua conta' }).waitFor();
    await b.getByRole('button', { name: 'Sair da conta' }).click();
    await b.getByRole('alert').filter({ hasText: 'Você saiu' }).waitFor();
    // A late protected request from the old generation must not log out a new account.
    let resolveOld;
    const oldGate = new Promise((resolve) => (resolveOld = resolve));
    let requested;
    const oldRequested = new Promise((resolve) => (requested = resolve));
    await a.route(
      '**/api/auth/users?limit=1',
      async (route) => {
        requested();
        await oldGate;
        await route
          .fulfill({ status: 401, contentType: 'application/json', body: '{}' })
          .catch(() => {});
      },
      { times: 1 },
    );
    await enter(a, users[0]);
    await connected(a, users[0]);
    await oldRequested;
    await a.getByRole('button', { name: 'Sair da conta' }).click();
    await enter(a, users[1]);
    await connected(a, users[1]);
    resolveOld();
    await a.waitForTimeout(150);
    await connected(a, users[1]);
    await a.getByRole('button', { name: 'Sair da conta' }).click();
    // Current HTTP 401 ends identity and its socket.
    await a.route(
      '**/api/auth/users?limit=1',
      (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
      { times: 1 },
    );
    await enter(a, users[0]);
    await a.getByRole('alert').filter({ hasText: 'autenticação não é mais válida' }).waitFor();
    // An invalid handshake must return to login, even if login itself returned 200.
    await a.route(
      '**/api/auth/login',
      async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        body.accessToken = body.accessToken.slice(0, -5) + 'xxxxx';
        await route.fulfill({ response, json: body });
      },
      { times: 1 },
    );
    await enter(a, users[0]);
    await a.getByRole('alert').filter({ hasText: 'autenticação não é mais válida' }).waitFor();
    // Valid short-lived JWT through the real server: expiration during connection.
    const key = createPrivateKey(
      readFileSync(process.env.WEB_TEST_JWT_PRIVATE_KEY || 'secrets/jwt-private.pem'),
    );
    async function shortLogin(route) {
      const response = await route.fetch();
      const body = await response.json();
      const exp = Math.floor(Date.now() / 1000) + 4;
      body.accessToken = await new SignJWT({
        sub: body.user.id,
        iss: 'scd-auth',
        aud: 'scd-chat',
        iat: exp - 3600,
        exp,
      })
        .setProtectedHeader({ alg: 'RS256' })
        .sign(key);
      await route.fulfill({ response, json: body });
    }
    await a.route('**/api/auth/login', shortLogin, { times: 1 });
    await enter(a, users[0]);
    await connected(a, users[0]);
    await a.getByRole('alert').filter({ hasText: 'sessão expirou' }).waitFor({ timeout: 10000 });
    // Simulate suspended timers/connection in a background tab, then recover focus.
    await a.route('**/api/auth/login', shortLogin, { times: 1 });
    await enter(a, users[0]);
    await connected(a, users[0]);
    await a.clock.install();
    await a.clock.pauseAt(new Date());
    await a.context().setOffline(true);
    await a.waitForTimeout(4500);
    await a.clock.setSystemTime(new Date(Date.now() + 5000));
    await a.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await a.getByRole('alert').filter({ hasText: 'sessão expirou' }).waitFor();
    await a.context().setOffline(false);
    console.log(
      'OK: browser desktop/mobile, duas sessões, erro/loading/logout/reload, memória, 401, handshake inválido, expiração e foco; resposta antiga isolada.',
    );
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
    await browser.close();
  }
}
