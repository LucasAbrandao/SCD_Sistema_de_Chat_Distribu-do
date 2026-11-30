import type { Message } from '@scd/contracts';
import type { ChatState } from './controller';

export function mergeMessages(
  state: ChatState,
  incoming: Message[],
  userId: string,
  timers: Map<string, ReturnType<typeof setTimeout>>,
) {
  const map = new Map(state.messages.map((message) => [message.id, message]));
  for (const message of incoming)
    if (message.conversationId === state.selected) map.set(message.id, message);
  const messages = [...map.values()].sort((a, b) =>
    BigInt(a.position) < BigInt(b.position)
      ? -1
      : BigInt(a.position) > BigInt(b.position)
        ? 1
        : a.id.localeCompare(b.id),
  );
  const attempts = state.attempts.map((attempt) => {
    if (
      !incoming.some(
        (message) =>
          message.senderId === userId && message.clientMessageId === attempt.clientMessageId,
      )
    )
      return attempt;
    clearTimeout(timers.get(attempt.clientMessageId));
    timers.delete(attempt.clientMessageId);
    return { ...attempt, state: 'persisted' as const };
  });
  return { messages, attempts };
}
