import type { Message } from '@scd/contracts';
import type { createSession } from '../session';
import type { Attempt, ChatState } from './controller';

export function createAttempts(
  session: ReturnType<typeof createSession>,
  getState: () => ChatState,
  update: (patch: Partial<ChatState>) => void,
  merge: (messages: Message[]) => void,
  timers: Map<string, ReturnType<typeof setTimeout>>,
) {
  function sendAttempt(attempt: Attempt) {
    const id = attempt.clientMessageId;
    const setAttempt = (patch: Partial<Attempt>) =>
      update({
        attempts: getState().attempts.map((a) =>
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
  return { sendAttempt };
}
