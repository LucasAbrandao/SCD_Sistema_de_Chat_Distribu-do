import type { Conversation, ConversationPage, Message, MessagePage } from '@scd/contracts';
import type { createSession } from '../session';
import type { ChatState } from './controller';

export function createSynchronization({
  session,
  signal,
  historySignal,
  getState,
  update,
  merge,
  getSelection,
  disposed,
  refreshNames,
}: {
  session: ReturnType<typeof createSession>;
  signal: AbortSignal;
  historySignal: () => AbortSignal;
  getState: () => ChatState;
  update: (patch: Partial<ChatState>) => void;
  merge: (messages: Message[]) => void;
  getSelection: () => number;
  disposed: () => boolean;
  refreshNames: () => Promise<void>;
}) {
  let listRunning = false,
    listAgain = false,
    historyRunning = false,
    historyAgain = false;
  let cursor = '0';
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
            { signal: signal },
          );
          conversations.push(...page.items);
          after = page.nextCursor;
        } while (after && !disposed());
        update({ conversations, listError: '', listLoading: false });
        void refreshNames();
      } catch {
        update({ listError: 'Não foi possível atualizar as conversas.', listLoading: false });
      }
    } while (listAgain && !disposed());
    listRunning = false;
  }
  async function refreshHistory() {
    if (!getState().selected) return;
    if (historyRunning) {
      historyAgain = true;
      return;
    }
    historyRunning = true;
    do {
      historyAgain = false;
      const id = getState().selected,
        generation = getSelection();
      if (!id) break;
      try {
        let after: string | null = cursor;
        do {
          const page: MessagePage = await session.http(
            `/api/chat/conversations/${id}/messages?limit=100&after=${after}`,
            { signal: historySignal() },
          );
          if (disposed() || generation !== getSelection()) break;
          merge(page.items);
          if (page.items.length) cursor = page.items[page.items.length - 1]!.position;
          after = page.nextCursor;
        } while (after);
        if (generation === getSelection()) update({ historyError: '', loading: false });
      } catch {
        if (generation === getSelection())
          update({ historyError: 'Não foi possível atualizar o histórico.', loading: false });
      }
    } while (historyAgain && !disposed());
    historyRunning = false;
  }
  return {
    refreshList,
    refreshHistory,
    cursor: () => cursor,
    resetCursor: () => {
      cursor = '0';
    },
  };
}
