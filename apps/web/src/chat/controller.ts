import type {
  Conversation,
  Message,
  SendMessage,
  User,
  UserSearchResult,
  ConversationPage,
  MessagePage,
  CreateConversation,
} from '@scd/contracts';
import type { createSession } from '../session';

type Session = ReturnType<typeof createSession>;
type Attempt = SendMessage & {
  state: 'pending' | 'uncertain' | 'error' | 'persisted';
  error?: string;
};
export type ChatState = {
  conversations: Conversation[];
  users: Record<string, string>;
  selected: string | null;
  messages: Message[];
  attempts: Attempt[];
  results: User[];
  search: string;
  listError: string;
  historyError: string;
  searchError: string;
  namesError: boolean;
  loading: boolean;
  listLoading: boolean;
  searchLoading: boolean;
  searched: boolean;
  groupOpen: boolean;
  groupName: string;
  groupMembers: User[];
  groupPending: boolean;
  groupBusy: boolean;
  groupError: string;
};
export function createChat(session: Session, user: User, changed: (state: ChatState) => void) {
  let state: ChatState = {
    conversations: [],
    users: { [user.id]: user.username },
    selected: null,
    messages: [],
    attempts: [],
    results: [],
    search: '',
    listError: '',
    historyError: '',
    searchError: '',
    namesError: false,
    loading: false,
    listLoading: true,
    searchLoading: false,
    searched: false,
    groupOpen: false,
    groupName: '',
    groupMembers: [],
    groupPending: false,
    groupBusy: false,
    groupError: '',
  };
  let groupInFlight = false;
  let disposed = false,
    selection = 0,
    searchGeneration = 0,
    creationGeneration = 0,
    listRunning = false,
    listAgain = false,
    historyRunning = false,
    historyAgain = false,
    usersRunning = false,
    usersAgain = false;
  const chatAbort = new AbortController();
  let historyAbort = new AbortController(),
    searchAbort = new AbortController();
  let cursor = '0';
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const update = (patch: Partial<ChatState>) => {
    if (!disposed) {
      state = { ...state, ...patch };
      changed(state);
    }
  };
  function merge(messages: Message[]) {
    const map = new Map(state.messages.map((m) => [m.id, m]));
    for (const m of messages) if (m.conversationId === state.selected) map.set(m.id, m);
    const all = [...map.values()].sort((a, b) =>
      BigInt(a.position) < BigInt(b.position)
        ? -1
        : BigInt(a.position) > BigInt(b.position)
          ? 1
          : a.id.localeCompare(b.id),
    );
    const attempts = state.attempts.map((a) => {
      if (!messages.some((m) => m.senderId === user.id && m.clientMessageId === a.clientMessageId))
        return a;
      clearTimeout(timers.get(a.clientMessageId));
      timers.delete(a.clientMessageId);
      return { ...a, state: 'persisted' as const };
    });
    update({ messages: all, attempts });
  }
  async function users() {
    if (usersRunning) {
      usersAgain = true;
      return;
    }
    usersRunning = true;
    do {
      usersAgain = false;
      try {
        let after: string | null = null;
        const names = { ...state.users };
        do {
          const page: UserSearchResult = await session.http(
            `/api/auth/users?limit=100${after ? `&after=${after}` : ''}`,
            { signal: chatAbort.signal },
          );
          for (const u of page.items) names[u.id] = u.username;
          after = page.nextCursor;
        } while (after && !disposed);
        update({ users: names, namesError: false });
      } catch {
        update({ namesError: true });
      }
    } while (usersAgain && !disposed);
    usersRunning = false;
  }
  async function refreshList() {
    if (listRunning) {
      listAgain = true;
      return;
    }
    listRunning = true;
    do {
      listAgain = false;
      try {
        let after: string | null = null;
        const conversations: Conversation[] = [];
        do {
          const page: ConversationPage = await session.http(
            `/api/chat/conversations?limit=100${after ? `&after=${after}` : ''}`,
            { signal: chatAbort.signal },
          );
          conversations.push(...page.items);
          after = page.nextCursor;
        } while (after && !disposed);
        update({ conversations, listError: '', listLoading: false });
        void users();
      } catch {
        update({ listError: 'Não foi possível atualizar as conversas.', listLoading: false });
      }
    } while (listAgain && !disposed);
    listRunning = false;
  }
  async function refreshHistory() {
    if (!state.selected) return;
    if (historyRunning) {
      historyAgain = true;
      return;
    }
    historyRunning = true;
    do {
      historyAgain = false;
      const id = state.selected,
        generation = selection;
      if (!id) break;
      try {
        let after: string | null = cursor;
        do {
          const page: MessagePage = await session.http(
            `/api/chat/conversations/${id}/messages?limit=100&after=${after}`,
            { signal: historyAbort.signal },
          );
          if (disposed || generation !== selection) break;
          merge(page.items);
          if (page.items.length) cursor = page.items[page.items.length - 1]!.position;
          after = page.nextCursor;
        } while (after);
        if (generation === selection) update({ historyError: '', loading: false });
      } catch {
        if (generation === selection)
          update({ historyError: 'Não foi possível atualizar o histórico.', loading: false });
      }
    } while (historyAgain && !disposed);
    historyRunning = false;
  }
  function cancelGroup() {
    creationGeneration++;
    searchGeneration++;
    searchAbort.abort();
    update({
      groupOpen: false,
      groupName: '',
      groupMembers: [],
      groupPending: false,
      groupError: '',
      results: [],
      searched: false,
      searchLoading: false,
      searchError: '',
    });
  }
  function select(id: string | null) {
    cancelGroup();
    historyAbort.abort();
    historyAbort = new AbortController();
    selection++;
    cursor = '0';
    update({ selected: id, messages: [], historyError: '', loading: !!id });
    if (id) void refreshHistory();
  }
  async function search(query: string) {
    searchAbort.abort();
    searchAbort = new AbortController();
    const generation = ++searchGeneration;
    update({ search: query, results: [], searchError: '', searchLoading: true, searched: true });
    try {
      let after: string | null = null;
      const results: User[] = [];
      do {
        const page: UserSearchResult = await session.http(
          `/api/auth/users?limit=100&q=${encodeURIComponent(query)}${after ? `&after=${after}` : ''}`,
          { signal: searchAbort.signal },
        );
        if (generation !== searchGeneration || disposed) return;
        results.push(...page.items.filter((u) => u.id !== user.id));
        after = page.nextCursor;
      } while (after);
      update({ results, searchLoading: false });
    } catch {
      if (generation === searchGeneration)
        update({ searchError: 'Não foi possível buscar usuários.', searchLoading: false });
    }
  }
  async function create(other: User) {
    const generation = selection,
      queryGeneration = searchGeneration,
      creation = ++creationGeneration;
    update({ searchError: '' });
    try {
      const conversation = await session.http<Conversation>('/api/chat/conversations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          type: 'private',
          participantIds: [user.id, other.id],
        } satisfies CreateConversation),
        signal: chatAbort.signal,
      });
      if (
        disposed ||
        generation !== selection ||
        queryGeneration !== searchGeneration ||
        creation !== creationGeneration
      )
        return;
      update({
        users: { ...state.users, [other.id]: other.username },
        results: [],
        search: '',
        searched: false,
      });
      select(conversation.id);
      void refreshList();
    } catch {
      if (
        !disposed &&
        generation === selection &&
        queryGeneration === searchGeneration &&
        creation === creationGeneration
      )
        update({ searchError: 'Não foi possível abrir a conversa.' });
    }
  }
  function openGroup() {
    cancelGroup();
    update({ groupOpen: true, groupBusy: groupInFlight });
  }
  function setGroupName(name: string) {
    if (!state.groupOpen || state.groupPending) return;
    update({ groupName: name, groupError: '' });
  }
  function addGroupMember(member: User) {
    if (
      !state.groupOpen ||
      state.groupPending ||
      member.id.toLowerCase() === user.id.toLowerCase() ||
      state.groupMembers.some((m) => m.id.toLowerCase() === member.id.toLowerCase())
    )
      return;
    update({
      groupMembers: [...state.groupMembers, member],
      users: { ...state.users, [member.id]: member.username },
      groupError: '',
    });
  }
  function removeGroupMember(id: string) {
    if (!state.groupOpen || state.groupPending) return;
    update({ groupMembers: state.groupMembers.filter((m) => m.id !== id), groupError: '' });
  }
  async function createGroup() {
    if (!state.groupOpen || groupInFlight) return;
    const name = state.groupName.trim(),
      members = state.groupMembers;
    if (
      !name ||
      [...name].length > 100 ||
      // eslint-disable-next-line no-control-regex -- NUL must be rejected by this validator.
      /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(name) ||
      members.length < 1 ||
      members.length > 99
    ) {
      update({
        groupError:
          'Informe um nome válido de até 100 caracteres e selecione de 1 a 99 participantes.',
      });
      return;
    }
    const generation = ++creationGeneration;
    groupInFlight = true;
    update({ groupPending: true, groupBusy: true, groupError: '' });
    try {
      const conversation = await session.http<Conversation>('/api/chat/conversations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          type: 'group',
          name,
          participantIds: [user.id, ...members.map((m) => m.id)],
        } satisfies CreateConversation),
        signal: chatAbort.signal,
      });
      if (disposed || generation !== creationGeneration) {
        if (!disposed) void refreshList();
        return;
      }
      select(conversation.id);
      void refreshList();
    } catch {
      if (!disposed && generation === creationGeneration)
        update({
          groupPending: false,
          groupError: 'Não foi possível criar o grupo. Tente novamente.',
        });
    } finally {
      groupInFlight = false;
      update({ groupBusy: false });
    }
  }
  function sendAttempt(attempt: Attempt) {
    const id = attempt.clientMessageId;
    const setAttempt = (patch: Partial<Attempt>) =>
      update({
        attempts: state.attempts.map((a) =>
          a.clientMessageId === id && a.state !== 'persisted' ? { ...a, ...patch } : a,
        ),
      });
    if (
      !session.send(
        {
          conversationId: attempt.conversationId,
          clientMessageId: attempt.clientMessageId,
          content: attempt.content,
        },
        (result) => {
          clearTimeout(timers.get(id));
          timers.delete(id);
          if (result.ok) merge([result.message]);
          else setAttempt({ state: 'error', error: result.error.message });
        },
      )
    ) {
      setAttempt({ state: 'uncertain', error: 'Sem conexão. Tente novamente.' });
      return;
    }
    setAttempt({ state: 'pending', error: undefined });
    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id);
        setAttempt({ state: 'uncertain', error: 'Confirmação não recebida. Tente novamente.' });
      }, 5000),
    );
  }
  function send(content: string) {
    if (
      !state.selected ||
      !content.trim() ||
      [...content].length > 4000 ||
      // eslint-disable-next-line no-control-regex -- NUL must be rejected by this validator.
      /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(content)
    )
      return false;
    const attempt: Attempt = {
      conversationId: state.selected,
      clientMessageId: crypto.randomUUID(),
      content,
      state: 'pending',
    };
    update({ attempts: [...state.attempts, attempt] });
    sendAttempt(attempt);
    return true;
  }
  const sync = () => {
    void refreshList();
    void refreshHistory();
  };
  const unsubscribe = session.subscribe((event, message) => {
    if (event === 'message' && message) {
      merge([message]);
      void refreshList();
      if (
        message.conversationId === state.selected &&
        BigInt(message.position) > BigInt(cursor) + 1n
      )
        void refreshHistory();
    }
    if (event === 'connect') sync();
    if (event === 'disconnect') {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      update({
        attempts: state.attempts.map((a) =>
          a.state === 'pending'
            ? { ...a, state: 'uncertain', error: 'Conexão interrompida. Tente novamente.' }
            : a,
        ),
      });
    }
  });
  const focus = () => sync();
  window.addEventListener('focus', focus);
  document.addEventListener('visibilitychange', focus);
  const interval = setInterval(sync, 5000);
  sync();
  return {
    select,
    search,
    create,
    openGroup,
    cancelGroup,
    setGroupName,
    addGroupMember,
    removeGroupMember,
    createGroup,
    send,
    retry: (id: string) => {
      const a = state.attempts.find((x) => x.clientMessageId === id);
      if (a && a.state !== 'pending' && a.state !== 'persisted') sendAttempt(a);
    },
    sync,
    dispose: () => {
      disposed = true;
      selection++;
      searchGeneration++;
      chatAbort.abort();
      historyAbort.abort();
      searchAbort.abort();
      unsubscribe();
      clearInterval(interval);
      timers.forEach(clearTimeout);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
    },
  };
}
