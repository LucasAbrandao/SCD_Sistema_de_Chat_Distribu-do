import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const directoryCode = ts.transpileModule(
  readFileSync('apps/web/src/chat/user-directory.ts', 'utf8'),
  {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  },
).outputText;
const directoryUrl = 'data:text/javascript;base64,' + Buffer.from(directoryCode).toString('base64');
const messagesCode = ts.transpileModule(readFileSync('apps/web/src/chat/messages.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const messagesUrl = 'data:text/javascript;base64,' + Buffer.from(messagesCode).toString('base64');
const attemptsCode = ts.transpileModule(readFileSync('apps/web/src/chat/attempts.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const attemptsUrl = 'data:text/javascript;base64,' + Buffer.from(attemptsCode).toString('base64');
const synchronizationCode = ts.transpileModule(
  readFileSync('apps/web/src/chat/synchronization.ts', 'utf8'),
  {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  },
).outputText;
const synchronizationUrl =
  'data:text/javascript;base64,' + Buffer.from(synchronizationCode).toString('base64');
const code = ts
  .transpileModule(readFileSync('apps/web/src/chat/controller.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  })
  .outputText.replace("'./user-directory'", JSON.stringify(directoryUrl))
  .replace("'./messages'", JSON.stringify(messagesUrl))
  .replace("'./attempts'", JSON.stringify(attemptsUrl))
  .replace("'./synchronization'", JSON.stringify(synchronizationUrl));
const { createChat } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
);
globalThis.window = new EventTarget();
globalThis.document = new EventTarget();
const tick = () => new Promise((r) => setTimeout(r, 0));
const user = { id: 'me', username: 'me' };
const msg = (position, id = 'm' + position) => ({
  id,
  conversationId: 'c',
  senderId: 'other',
  clientMessageId: 'x' + id,
  content: id,
  position: String(position),
  createdAt: new Date().toISOString(),
});
test('HTTP cursor remains independent of higher event; pages merge without duplicates and use bigint order', async () => {
  let state, listener, release;
  const seen = [];
  const gate = new Promise((r) => (release = r));
  const session = {
    subscribe: (f) => ((listener = f), () => {}),
    send: () => false,
    http: async (url) => {
      if (url.includes('/messages')) {
        seen.push(url);
        if (seen.length === 1) {
          await gate;
          return { items: [msg(1), msg(2)], nextCursor: '2' };
        }
        if (seen.length === 2)
          return { items: [msg(3), msg('9007199254740993')], nextCursor: null };
        return { items: [], nextCursor: null };
      }
      return { items: [], nextCursor: null };
    },
  };
  const c = createChat(session, user, (s) => (state = s));
  c.select('c');
  await tick();
  listener('message', msg('9007199254740993'));
  release();
  await tick();
  await tick();
  assert.match(seen[0], /after=0/);
  assert.match(seen[1], /after=2/);
  assert.deepEqual(
    state.messages.map((m) => m.position),
    ['1', '2', '3', '9007199254740993'],
  );
  c.dispose();
});
test('retry retains payload and a late error cannot regress a persisted attempt', async () => {
  let state, listener;
  const sent = [],
    acks = [];
  const session = {
    subscribe: (f) => ((listener = f), () => {}),
    http: async () => ({ items: [], nextCursor: null }),
    send: (input, ack) => (sent.push(input), acks.push(ack), true),
  };
  const c = createChat(session, user, (s) => (state = s));
  c.select('c');
  await tick();
  assert.equal(c.send('texto'), true);
  listener('disconnect');
  c.retry(sent[0].clientMessageId);
  assert.deepEqual(sent[0], sent[1]);
  const persisted = {
    ...msg(1),
    senderId: 'me',
    clientMessageId: sent[0].clientMessageId,
    content: 'texto',
  };
  listener('message', persisted);
  acks[0]({ ok: false, error: { message: 'tardio' } });
  assert.equal(state.attempts[0].state, 'persisted');
  assert.equal(state.messages.length, 1);
  c.dispose();
});
test('old history cannot replace a new selection', async () => {
  let state, release;
  const gate = new Promise((r) => (release = r));
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url) => {
      if (url.includes('/c/messages')) {
        await gate;
        return { items: [msg(1)], nextCursor: null };
      }
      if (url.includes('/d/messages'))
        return { items: [{ ...msg(1, 'new'), conversationId: 'd' }], nextCursor: null };
      return { items: [], nextCursor: null };
    },
  };
  const c = createChat(session, user, (s) => (state = s));
  c.select('c');
  await tick();
  c.select('d');
  release();
  await tick();
  await tick();
  assert.equal(state.selected, 'd');
  assert.deepEqual(
    state.messages.map((m) => m.id),
    ['new'],
  );
  c.dispose();
});
test('search exposes loading and empty, and obsolete creation cannot select or report error', async () => {
  let state, releaseSearch, releaseCreate;
  const searchGate = new Promise((r) => (releaseSearch = r));
  const createGate = new Promise((_, reject) => (releaseCreate = reject));
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url, init) => {
      if (init?.method === 'POST') return createGate;
      if (url.includes('q=first')) {
        await searchGate;
        return { items: [], nextCursor: null };
      }
      return { items: [], nextCursor: null };
    },
  };
  const c = createChat(session, user, (s) => (state = s));
  const pending = c.search('first');
  assert.equal(state.searchLoading, true);
  releaseSearch();
  await pending;
  assert.equal(state.searchLoading, false);
  assert.equal(state.searched, true);
  assert.deepEqual(state.results, []);
  const creation = c.create({ id: 'other', username: 'other' });
  await c.search('new');
  releaseCreate(new Error('late'));
  await creation;
  assert.equal(state.searchError, '');
  assert.equal(state.selected, null);
  c.dispose();
});
test('dispose aborts ongoing list and name requests', async () => {
  let signals = [];
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url, init) => {
      signals.push(init?.signal);
      if (url.includes('/conversations')) return { items: [], nextCursor: null };
      return new Promise(() => {});
    },
  };
  const c = createChat(session, user, () => {});
  await tick();
  c.dispose();
  assert.ok(signals.length >= 2);
  assert.ok(signals.every((signal) => signal?.aborted));
});
test('list refresh starts from zero and finds a new UUID before the old cursor', async () => {
  let state,
    scans = 0;
  const cursors = [];
  const conversation = (id) => ({
    id,
    type: 'private',
    participantIds: [],
    name: null,
    createdAt: '',
  });
  const first = '10000000-0000-4000-8000-000000000001',
    last = 'f0000000-0000-4000-8000-000000000001',
    added = '00000000-0000-4000-8000-000000000001';
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url) => {
      if (url.startsWith('/api/chat/conversations?')) {
        cursors.push(url);
        if (!url.includes('after=')) {
          scans++;
          return {
            items: scans === 1 ? [conversation(first)] : [conversation(added), conversation(first)],
            nextCursor: first,
          };
        }
        return { items: [conversation(last)], nextCursor: null };
      }
      return { items: [], nextCursor: null };
    },
  };
  const c = createChat(session, user, (s) => (state = s));
  await tick();
  c.sync();
  await tick();
  assert.equal(cursors.filter((url) => !url.includes('after=')).length, 2);
  assert.deepEqual(
    state.conversations.map((x) => x.id),
    [added, first, last],
  );
  c.dispose();
});
test('late search cannot overwrite a newer query', async () => {
  let state, release;
  const gate = new Promise((r) => (release = r));
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url) => {
      if (url.includes('q=old')) {
        await gate;
        return { items: [{ id: 'old', username: 'old' }], nextCursor: null };
      }
      if (url.includes('q=new'))
        return { items: [{ id: 'new', username: 'new' }], nextCursor: null };
      return { items: [], nextCursor: null };
    },
  };
  const c = createChat(session, user, (s) => (state = s));
  const old = c.search('old');
  await c.search('new');
  release();
  await old;
  assert.equal(state.search, 'new');
  assert.deepEqual(
    state.results.map((x) => x.username),
    ['new'],
  );
  c.dispose();
});
test('most recent creation wins regardless of response order and ignores older errors', async () => {
  for (const order of ['older-first', 'newer-first', 'older-error']) {
    let state;
    const pending = [];
    const session = {
      subscribe: () => () => {},
      send: () => false,
      http: async (url, init) => {
        if (init?.method === 'POST')
          return new Promise((resolve, reject) => pending.push({ resolve, reject }));
        return { items: [], nextCursor: null };
      },
    };
    const c = createChat(session, user, (s) => (state = s));
    const a = c.create({ id: 'a', username: 'a' });
    const b = c.create({ id: 'b', username: 'b' });
    const conversation = (id) => ({
      id,
      type: 'private',
      name: null,
      participantIds: ['me', id],
      createdAt: '',
    });
    if (order === 'older-first') {
      pending[0].resolve(conversation('a'));
      await a;
      assert.equal(state.selected, null);
      pending[1].resolve(conversation('b'));
    } else if (order === 'newer-first') {
      pending[1].resolve(conversation('b'));
      await b;
      pending[0].resolve(conversation('a'));
    } else {
      pending[0].reject(new Error('old failure'));
      await a;
      assert.equal(state.searchError, '');
      pending[1].resolve(conversation('b'));
    }
    await Promise.all([a, b]);
    assert.equal(state.selected, 'b');
    assert.equal(state.searchError, '');
    c.dispose();
  }
});
test('group validation, unique members, pending guard and explicit repeat', async () => {
  let state;
  const posts = [],
    pending = [];
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url, init) => {
      if (init?.method === 'POST') {
        posts.push(JSON.parse(init.body));
        return new Promise((resolve, reject) => pending.push({ resolve, reject }));
      }
      return { items: [], nextCursor: null };
    },
  };
  const c = createChat(session, user, (s) => (state = s));
  c.openGroup();
  c.setGroupName('😀'.repeat(100));
  await c.createGroup();
  assert.match(state.groupError, /participantes/);
  c.addGroupMember({ id: 'a', username: 'A' });
  c.addGroupMember({ id: 'A', username: 'A' });
  c.addGroupMember(user);
  assert.equal(state.groupMembers.length, 1);
  const first = c.createGroup();
  await c.createGroup();
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].participantIds, ['me', 'a']);
  assert.equal(posts[0].name, '😀'.repeat(100));
  c.setGroupName('changed');
  assert.equal(state.groupName, '😀'.repeat(100));
  pending[0].reject(Error());
  await first;
  assert.equal(state.groupPending, false);
  assert.equal(state.groupMembers.length, 1);
  const second = c.createGroup();
  pending[1].resolve({ id: 'g', type: 'group', name: 'g', participantIds: ['me', 'a'] });
  await second;
  assert.equal(state.selected, 'g');
  c.openGroup();
  c.setGroupName('g');
  c.addGroupMember({ id: 'a', username: 'A' });
  const third = c.createGroup();
  assert.equal(posts.length, 3);
  c.cancelGroup();
  c.openGroup();
  c.setGroupName('novo');
  c.addGroupMember({ id: 'a', username: 'A' });
  await c.createGroup();
  assert.equal(posts.length, 3);
  assert.equal(state.groupBusy, true);
  pending[2].resolve({ id: 'old' });
  await third;
  assert.equal(state.groupName, 'novo');
  assert.equal(state.groupBusy, false);
  assert.equal(state.selected, 'g');
  const fourth = c.createGroup();
  assert.equal(posts.length, 4);
  pending[3].reject(Error());
  await fourth;
  c.setGroupName('\ud800');
  await c.createGroup();
  assert.match(state.groupError, /nome válido/);
  c.dispose();
});
test('mixed list includes new group before earlier cursor', async () => {
  let state,
    scan = 0;
  const conv = (id, type) => ({
    id,
    type,
    name: type === 'group' ? 'grupo' : null,
    participantIds: [],
    createdAt: '',
  });
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url) =>
      url.startsWith('/api/chat/conversations?')
        ? {
            items:
              ++scan === 1 ? [conv('b', 'private')] : [conv('a', 'group'), conv('b', 'private')],
            nextCursor: null,
          }
        : { items: [], nextCursor: null },
  };
  const c = createChat(session, user, (s) => (state = s));
  await tick();
  c.sync();
  await tick();
  assert.deepEqual(
    state.conversations.map((x) => x.type),
    ['group', 'private'],
  );
  c.dispose();
});
test('selection, cancellation and dispose discard obsolete group results', async () => {
  for (const outcome of ['success', 'error', 'dispose']) {
    let state, pending;
    const session = {
      subscribe: () => () => {},
      send: () => false,
      http: async (url, init) =>
        init?.method === 'POST'
          ? new Promise((resolve, reject) => (pending = { resolve, reject }))
          : { items: [], nextCursor: null },
    };
    const c = createChat(session, user, (s) => (state = s));
    c.openGroup();
    c.setGroupName('antigo');
    c.addGroupMember({ id: 'a', username: 'a' });
    const p = c.createGroup();
    c.select('private');
    c.openGroup();
    c.setGroupName('atual');
    if (outcome === 'dispose') c.dispose();
    if (outcome === 'error') pending.reject(Error());
    else pending.resolve({ id: 'old' });
    await p;
    assert.equal(state.selected, 'private');
    assert.equal(state.groupName, 'atual');
    assert.equal(state.groupError, '');
    c.dispose();
  }
});

test('directory paginates once, coalesces requests and refreshes for a new participant', async () => {
  let state, listener, release;
  const gate = new Promise((resolve) => (release = resolve));
  const people = Array.from({ length: 105 }, (_, i) => ({ id: `u${i}`, username: `name${i}` }));
  let conversations = [{ id: 'z', type: 'private', participantIds: ['me', 'u104'] }];
  const urls = [];
  const session = {
    subscribe: (fn) => ((listener = fn), () => {}),
    send: () => false,
    http: async (url) => {
      if (url.startsWith('/api/auth/users')) {
        urls.push(url);
        if (urls.length === 1) await gate;
        return url.includes('after=')
          ? { items: people.slice(100), nextCursor: null }
          : { items: people.slice(0, 100), nextCursor: 'u99' };
      }
      return { items: conversations, nextCursor: null };
    },
  };
  const chat = createChat(session, user, (value) => (state = value));
  await tick();
  chat.sync();
  listener('connect');
  globalThis.window.dispatchEvent(new Event('focus'));
  await tick();
  assert.equal(urls.length, 1);
  release();
  await tick();
  await tick();
  assert.equal(urls.length, 2);
  assert.equal(state.users.u104, 'name104');
  chat.sync();
  listener('message', msg(1));
  globalThis.window.dispatchEvent(new Event('focus'));
  await tick();
  await tick();
  // The event sender is also a required name; make it known before testing a stable cache.
  const afterUnknown = urls.length;
  people.push({ id: 'new', username: 'new name' });
  conversations = [{ id: 'a', type: 'private', participantIds: ['me', 'new'] }];
  chat.sync();
  await tick();
  await tick();
  assert.equal(state.users.new, 'new name');
  assert.equal(urls.length, afterUnknown + 2);
  chat.sync();
  listener('connect');
  await tick();
  assert.equal(urls.length, afterUnknown + 2);
  chat.dispose();
});

test('directory retries failures on a later sync and preserves names from search', async () => {
  let state,
    attempts = 0;
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url) => {
      if (url.includes('q='))
        return { items: [{ id: 'known', username: 'known name' }], nextCursor: null };
      if (url.startsWith('/api/auth/users')) {
        attempts++;
        if (attempts === 1) throw new Error('offline');
        return { items: [{ id: 'new', username: 'new name' }], nextCursor: null };
      }
      return {
        items: [{ id: 'c', type: 'private', participantIds: ['me', 'new'] }],
        nextCursor: null,
      };
    },
  };
  const chat = createChat(session, user, (value) => (state = value));
  await tick();
  assert.equal(attempts, 1);
  assert.equal(state.namesError, true);
  await chat.search('known');
  assert.equal(state.users.known, 'known name');
  chat.sync();
  await tick();
  assert.equal(attempts, 2);
  assert.equal(state.namesError, false);
  assert.equal(state.users.known, 'known name');
  assert.equal(state.users.new, 'new name');
  chat.dispose();
});

test('new demand during directory scan is rechecked and disposed cache does not leak', async () => {
  let state,
    release,
    calls = 0,
    newConversation = false;
  const gate = new Promise((resolve) => (release = resolve));
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url) => {
      if (url.startsWith('/api/auth/users')) {
        calls++;
        if (calls === 1) {
          await gate;
          return { items: [{ id: 'old', username: 'old name' }], nextCursor: null };
        }
        return { items: [{ id: 'new', username: 'new name' }], nextCursor: null };
      }
      return {
        items: newConversation ? [{ id: 'c', type: 'private', participantIds: ['me', 'new'] }] : [],
        nextCursor: null,
      };
    },
  };
  const first = createChat(session, user, (value) => (state = value));
  await tick();
  newConversation = true;
  first.sync();
  await tick();
  release();
  await tick();
  assert.equal(calls, 2);
  assert.equal(state.users.old, 'old name');
  assert.equal(state.users.new, 'new name');
  first.dispose();
  newConversation = false;
  const second = createChat(
    session,
    { id: 'another', username: 'another' },
    (value) => (state = value),
  );
  await tick();
  assert.equal(state.users.old, undefined);
  assert.equal(state.users.me, undefined);
  second.dispose();
});

test('polling and focus reuse known directory; dispose cleans interval and listeners', async () => {
  let state,
    listener,
    interval,
    stopped = false,
    unsubscribed = false,
    directories = 0;
  const originalSet = globalThis.setInterval,
    originalClear = globalThis.clearInterval;
  globalThis.setInterval = (fn, delay) => {
    assert.equal(delay, 5000);
    interval = fn;
    return 123;
  };
  globalThis.clearInterval = (id) => {
    assert.equal(id, 123);
    stopped = true;
  };
  const session = {
    subscribe: (fn) => (
      (listener = fn),
      () => {
        unsubscribed = true;
      }
    ),
    send: () => false,
    http: async (url) => {
      if (url.startsWith('/api/auth/users')) {
        directories++;
        return { items: [{ id: 'other', username: 'other name' }], nextCursor: null };
      }
      return {
        items: url.includes('/messages')
          ? []
          : [{ id: 'c', type: 'private', participantIds: ['me', 'other'] }],
        nextCursor: null,
      };
    },
  };
  try {
    const chat = createChat(session, user, (value) => (state = value));
    await tick();
    chat.select('c');
    await tick();
    assert.equal(state.users.other, 'other name');
    listener('message', msg(1));
    interval();
    globalThis.window.dispatchEvent(new Event('focus'));
    globalThis.document.dispatchEvent(new Event('visibilitychange'));
    await tick();
    await tick();
    assert.equal(directories, 1);
    chat.dispose();
    assert.equal(stopped, true);
    assert.equal(unsubscribed, true);
  } finally {
    globalThis.setInterval = originalSet;
    globalThis.clearInterval = originalClear;
  }
});

test('directory response after dispose cannot reach the next controller', async () => {
  let release,
    state,
    updates = 0,
    aborted;
  const gate = new Promise((resolve) => (release = resolve));
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url, options) => {
      if (url.startsWith('/api/auth/users')) {
        aborted = options.signal;
        await gate;
        return { items: [{ id: 'leak', username: 'leak' }], nextCursor: null };
      }
      return { items: [], nextCursor: null };
    },
  };
  const first = createChat(session, user, () => updates++);
  await tick();
  first.dispose();
  assert.equal(aborted.aborted, true);
  const before = updates;
  const second = createChat(
    session,
    { id: 'second', username: 'second' },
    (value) => (state = value),
  );
  release();
  await tick();
  assert.equal(updates, before);
  assert.equal(state.users.me, undefined);
  second.dispose();
});

test('failure on a later directory page retries on next sync without losing known names', async () => {
  let state,
    calls = 0;
  const session = {
    subscribe: () => () => {},
    send: () => false,
    http: async (url) => {
      if (url.includes('q='))
        return { items: [{ id: 'known', username: 'known' }], nextCursor: null };
      if (url.startsWith('/api/auth/users')) {
        calls++;
        if (url.includes('after=')) {
          if (calls === 2) throw new Error('page failed');
          return { items: [{ id: 'second', username: 'second' }], nextCursor: null };
        }
        return { items: [{ id: 'first', username: 'first' }], nextCursor: 'first' };
      }
      return {
        items: [{ id: 'c', type: 'private', participantIds: ['me', 'second'] }],
        nextCursor: null,
      };
    },
  };
  const chat = createChat(session, user, (value) => (state = value));
  await tick();
  assert.equal(calls, 2);
  assert.equal(state.namesError, true);
  await chat.search('known');
  chat.sync();
  await tick();
  assert.equal(calls, 4);
  assert.equal(state.users.known, 'known');
  assert.equal(state.users.second, 'second');
  assert.equal(state.namesError, false);
  chat.dispose();
});

test('ack timeout, retry, late callbacks and dispose preserve persisted attempts', async () => {
  let state, listener;
  const sent = [],
    callbacks = [],
    cleared = [];
  const session = {
    subscribe: (fn) => ((listener = fn), () => {}),
    send: (input) => (sent.push(input), true),
    http: async () => ({ items: [], nextCursor: null }),
  };
  const chat = createChat(session, user, (value) => (state = value));
  chat.select('c');
  await tick();
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = (fn, delay) => {
    assert.equal(delay, 5000);
    callbacks.push(fn);
    return callbacks.length;
  };
  globalThis.clearTimeout = (id) => cleared.push(id);
  try {
    assert.equal(chat.send('primeira'), true);
    assert.equal(state.attempts[0].state, 'pending');
    callbacks[0]();
    assert.equal(state.attempts[0].state, 'uncertain');
    chat.retry(sent[0].clientMessageId);
    assert.deepEqual(sent[1], sent[0]);
    assert.equal(state.attempts[0].state, 'pending');
    listener('message', {
      ...msg(1),
      senderId: user.id,
      clientMessageId: sent[0].clientMessageId,
      content: 'primeira',
    });
    assert.equal(state.attempts[0].state, 'persisted');
    assert.ok(cleared.includes(2));
    callbacks[0]();
    callbacks[1]();
    assert.equal(state.attempts[0].state, 'persisted');
    assert.equal(chat.send('segunda'), true);
    chat.dispose();
    assert.ok(cleared.includes(3));
  } finally {
    chat.dispose();
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
});
