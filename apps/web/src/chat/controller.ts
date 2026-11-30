import type {
  Conversation,
  Message,
  SendMessage,
  User,
  UserSearchResult,
  CreateConversation,
} from '@scd/contracts';
import type { createSession } from '../session';
import { createUserDirectory } from './user-directory';
import { mergeMessages } from './messages';
import { createAttempts } from './attempts';
import { createSynchronization } from './synchronization';

type Session = ReturnType<typeof createSession>;
export type Attempt = SendMessage & {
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
    creationGeneration = 0;
  const chatAbort = new AbortController();
  let historyAbort = new AbortController(),
    searchAbort = new AbortController();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const update = (patch: Partial<ChatState>) => {
    if (!disposed) {
      state = { ...state, ...patch };
      changed(state);
    }
  };
  function merge(messages: Message[]) {
    const { messages: all, attempts } = mergeMessages(state, messages, user.id, timers);
    update({ messages: all, attempts });
    void directory.refresh();
  }
  const directory = createUserDirectory(
    session,
    chatAbort.signal,
    () => state,
    update,
    () => disposed,
  );
  const synchronization = createSynchronization({
    session,
    signal: chatAbort.signal,
    historySignal: () => historyAbort.signal,
    getState: () => state,
    update,
    merge,
    getSelection: () => selection,
    disposed: () => disposed,
    refreshNames: directory.refresh,
  });
  const { refreshList, refreshHistory } = synchronization;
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
    synchronization.resetCursor();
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
      update({
        results,
        users: { ...state.users, ...Object.fromEntries(results.map((u) => [u.id, u.username])) },
        searchLoading: false,
      });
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
  const { sendAttempt } = createAttempts(session, () => state, update, merge, timers);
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
        BigInt(message.position) > BigInt(synchronization.cursor()) + 1n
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
