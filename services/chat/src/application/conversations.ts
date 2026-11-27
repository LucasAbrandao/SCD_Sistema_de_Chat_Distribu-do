import type {
  Conversation,
  ConversationPage,
  Message,
  MessagePage,
  SendMessage,
} from '@scd/contracts';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { checkExpiry, ApplicationError, invalid } from '../application/errors.js';
import { resolveUsers } from '../integration/auth-users.js';
import { transaction } from '../persistence/transaction.js';
import * as queries from '../persistence/conversations.js';
import { mapConversation, mapMessage } from '../persistence/rows.js';

export class Conversations {
  constructor(private pool: pg.Pool) {}
  async send(
    user: string,
    input: SendMessage,
    exp: number,
  ): Promise<{ message: Message; participants: string[] }> {
    return transaction(this.pool, exp, async (client) => {
      // Serialize the sender's idempotency key before locking any conversation.
      await queries.lockAttempt(client, user, input.clientMessageId);
      checkExpiry(exp);
      const conversation = await queries.findSendConversation(client, input.conversationId, user);
      checkExpiry(exp);
      if (!conversation.rowCount) throw new ApplicationError('NOT_FOUND');
      if (!conversation.rows[0].member) throw new ApplicationError('FORBIDDEN');
      const existing = await queries.findAttempt(client, user, input.clientMessageId);
      checkExpiry(exp);
      if (
        existing.rowCount &&
        (existing.rows[0].conversation_id !== input.conversationId ||
          existing.rows[0].content !== input.content)
      )
        throw new ApplicationError('CONFLICT');
      let row = existing.rows[0];
      if (!row) {
        const position = await queries.allocatePosition(client, input.conversationId);
        checkExpiry(exp);
        const inserted = await queries.insertMessage(
          client,
          randomUUID(),
          input.conversationId,
          user,
          input.clientMessageId,
          input.content,
          position.rows[0].position,
        );
        checkExpiry(exp);
        row = inserted.rows[0];
      }
      const members = await queries.findMembers(client, input.conversationId);
      checkExpiry(exp);
      return {
        message: mapMessage(row),
        participants: members.rows.map((r) => r.user_id),
      };
    });
  }
  async createResolved(
    input: Parameters<Conversations['create']>[0],
    exp: number,
    token: string,
    authUrl: string,
  ) {
    let found: boolean;
    try {
      found = await resolveUsers(authUrl, token, input.ids);
    } finally {
      checkExpiry(exp);
    }
    if (!found) throw invalid();
    return this.create(input, exp);
  }
  async create(
    input: { type: 'private'; ids: string[] } | { type: 'group'; ids: string[]; name: string },
    exp: number,
  ): Promise<{ created: boolean; conversation: Conversation }> {
    return transaction(this.pool, exp, async (client) => {
      const ids = input.ids;
      const id = randomUUID();
      if (input.type === 'group') {
        const inserted = await queries.insertGroup(client, id, input.name);
        checkExpiry(exp);
        await queries.insertMembers(client, id, ids);
        checkExpiry(exp);
        return {
          created: true,
          conversation: mapConversation({ ...inserted.rows[0], participants: ids }),
        };
      }
      const inserted = await queries.insertPrivate(client, id, ids);
      checkExpiry(exp);
      if (inserted.rowCount) {
        await queries.insertMembers(client, id, ids);
        checkExpiry(exp);
      }
      const result = await queries.findPrivate(client, ids);
      checkExpiry(exp);
      return { created: !!inserted.rowCount, conversation: mapConversation(result.rows[0]) };
    });
  }
  async list(
    user: string,
    limit: number,
    after: string | null,
    exp: number,
  ): Promise<ConversationPage> {
    return transaction(this.pool, exp, async (client) => {
      const result = await queries.listConversations(client, user, after, limit);
      checkExpiry(exp);
      const items = result.rows.slice(0, limit).map((row) => mapConversation(row));
      return { items, nextCursor: result.rows.length > limit ? items.at(-1)!.id : null };
    });
  }
  async messages(
    user: string,
    id: string,
    limit: number,
    after: string,
    exp: number,
  ): Promise<MessagePage> {
    return transaction(this.pool, exp, async (client) => {
      const conversation = await queries.findHistoryConversation(client, id, user);
      checkExpiry(exp);
      if (!conversation.rowCount) throw new ApplicationError('NOT_FOUND');
      if (!conversation.rows[0].member) throw new ApplicationError('FORBIDDEN');
      const result = await queries.listMessages(client, id, after, limit);
      checkExpiry(exp);
      const items = result.rows.slice(0, limit).map(mapMessage);
      return { items, nextCursor: result.rows.length > limit ? items.at(-1)!.position : null };
    });
  }
}
