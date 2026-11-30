import { io, type Socket } from 'socket.io-client';
import type {
  LoginResult,
  Message,
  SendMessage,
  MessageAck,
  ServerToClientEvents,
  ClientToServerEvents,
} from '@scd/contracts';
export type SessionState = {
  user: LoginResult['user'] | null;
  pending: boolean;
  notice: string;
  connection: string;
};
// One generation owns every request and socket; obsolete callbacks cannot restore a session.
export function createSession(onChange: (state: SessionState) => void) {
  let state: SessionState = { user: null, pending: false, notice: '', connection: '' };
  let generation = 0;
  let socket: Socket<ServerToClientEvents, ClientToServerEvents> | undefined;
  let request: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expiresAt = 0;
  let token = '';
  const listeners = new Set<
    (event: 'connect' | 'disconnect' | 'message', message?: Message) => void
  >();
  const requests = new Set<AbortController>();
  const notify = (event: 'connect' | 'disconnect' | 'message', message?: Message) =>
    listeners.forEach((listener) => listener(event, message));
  const update = (patch: Partial<SessionState>) => {
    state = { ...state, ...patch };
    onChange(state);
  };
  function clear() {
    generation++;
    token = '';
    requests.forEach((r) => r.abort());
    requests.clear();
    request?.abort();
    request = undefined;
    socket?.removeAllListeners();
    socket?.disconnect();
    socket = undefined;
    clearTimeout(timer);
    expiresAt = 0;
  }
  function logout(notice = 'Você saiu da sua conta.') {
    clear();
    update({ user: null, pending: false, connection: '', notice });
  }
  function checkExpiry() {
    if (expiresAt && Date.now() >= expiresAt) logout('Sua sessão expirou. Entre novamente.');
  }
  async function login(username: string, password: string) {
    clear();
    const current = generation;
    request = new AbortController();
    update({ user: null, pending: true, notice: '', connection: '' });
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
        signal: request.signal,
      });
      if (current !== generation) return;
      if (!response.ok) {
        update({
          pending: false,
          notice:
            response.status === 401
              ? 'Usuário ou senha incorretos.'
              : 'Não foi possível entrar. Tente novamente.',
        });
        return;
      }
      const result: LoginResult = await response.json();
      if (current !== generation) return;
      // JWT exp is the server deadline, including time spent in transit and background tabs.
      const payload = JSON.parse(
        atob(result.accessToken.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/')),
      );
      expiresAt = payload.exp * 1000;
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        logout('Sua sessão expirou. Entre novamente.');
        return;
      }
      token = result.accessToken;
      update({ user: result.user, pending: false, connection: 'Conectando…' });
      timer = setTimeout(checkExpiry, Math.max(0, expiresAt - Date.now()));
      const active = () => current === generation;
      socket = io({
        transports: ['websocket'],
        auth: { token: result.accessToken },
        autoConnect: false,
      });
      socket.on('connect', () => {
        if (active()) {
          checkExpiry();
          if (active()) update({ connection: 'Conexão autenticada' });
          notify('connect');
        }
      });
      socket.on('disconnect', () => {
        if (active()) {
          update({ connection: 'Reconectando…' });
          notify('disconnect');
        }
      });
      socket.on('message:new', (message: Message) => {
        if (active()) notify('message', message);
      });
      socket.on('auth:expired', () => {
        if (active()) logout('Sua sessão expirou. Entre novamente.');
      });
      socket.on('connect_error', (error) => {
        if (active()) {
          if ((error as Error & { data?: { code?: string } }).data?.code === 'UNAUTHENTICATED')
            logout('Sua autenticação não é mais válida. Entre novamente.');
          else update({ connection: 'Conexão indisponível. Tentando reconectar…' });
        }
      });
      socket.connect();
      // Confirm HTTP identity as well as the authenticated persistent connection.
      const identity = await fetch('/api/auth/users?limit=1', {
        headers: { authorization: `Bearer ${result.accessToken}` },
        signal: request.signal,
      });
      if (active() && identity.status === 401)
        logout('Sua autenticação não é mais válida. Entre novamente.');
    } catch {
      if (current === generation) {
        if (!state.user)
          update({
            pending: false,
            notice: 'Não foi possível conectar. Confira sua conexão e tente novamente.',
          });
      }
    }
  }
  async function http<T>(url: string, init: RequestInit = {}): Promise<T> {
    const current = generation;
    const abort = new AbortController();
    requests.add(abort);
    const cancel = () => abort.abort();
    if (init.signal?.aborted) cancel();
    else init.signal?.addEventListener('abort', cancel, { once: true });
    try {
      const response = await fetch(url, {
        ...init,
        headers: { ...init.headers, authorization: `Bearer ${token}` },
        signal: abort.signal,
      });
      if (current !== generation) throw new Error('obsolete');
      if (response.status === 401) {
        logout('Sua autenticação não é mais válida. Entre novamente.');
        throw new Error('unauthenticated');
      }
      if (!response.ok) throw new Error('request failed');
      const data = (await response.json()) as T;
      if (current !== generation) throw new Error('obsolete');
      return data;
    } finally {
      init.signal?.removeEventListener('abort', cancel);
      requests.delete(abort);
    }
  }
  function send(input: SendMessage, ack: (result: MessageAck) => void): boolean {
    if (!socket?.connected) return false;
    const current = generation;
    socket.emit('message:send', input, (result: MessageAck) => {
      if (current === generation) ack(result);
    });
    return true;
  }
  return {
    login,
    logout,
    checkExpiry,
    http,
    send,
    subscribe: (
      listener: (event: 'connect' | 'disconnect' | 'message', message?: Message) => void,
    ) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: clear,
  };
}
