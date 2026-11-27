import type { UserSearchResult } from '@scd/contracts';
import type { createSession } from '../session';
import type { ChatState } from './controller';

// Each controller owns its directory; missing IDs are retried on a later sync.
export function createUserDirectory(
  session: ReturnType<typeof createSession>,
  signal: AbortSignal,
  getState: () => ChatState,
  update: (patch: Partial<ChatState>) => void,
  disposed: () => boolean,
) {
  let running = false;
  let bootstrapped = false;
  let demandVersion = 0;
  const missing = () => {
    const state = getState();
    return new Set(
      [
        ...state.conversations.flatMap((conversation) => conversation.participantIds),
        ...state.messages.map((message) => message.senderId),
      ].filter((id) => !state.users[id]),
    );
  };
  async function refresh() {
    if (disposed()) return;
    const needed = missing();
    if (running) {
      if (needed.size) demandVersion++;
      return;
    }
    if (bootstrapped && !needed.size && !getState().namesError) return;
    running = true;
    try {
      let repeat = true;
      while (repeat && !disposed()) {
        const before = new Set(missing());
        const version = demandVersion;
        let after: string | null = null;
        const names: Record<string, string> = {};
        do {
          const page: UserSearchResult = await session.http(
            `/api/auth/users?limit=100${after ? `&after=${after}` : ''}`,
            { signal },
          );
          if (disposed()) return;
          for (const user of page.items) names[user.id] = user.username;
          after = page.nextCursor;
        } while (after);
        update({ users: { ...getState().users, ...names }, namesError: false });
        bootstrapped = true;
        const remaining = missing();
        repeat = demandVersion !== version && [...remaining].some((id) => !before.has(id));
      }
    } catch {
      update({ namesError: true });
    } finally {
      running = false;
    }
  }
  return { refresh };
}
