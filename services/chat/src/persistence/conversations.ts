import type {
  Conversation,
  ConversationPage,
  Message,
  MessagePage,
  SendMessage,
} from '@scd/contracts';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { checkExpiry, HttpError } from '../domain/conversations.js';

type ConversationRow = {
  id: string;
  type: 'private' | 'group';
  name: string | null;
  created_at: Date;
  participants: string[];
};
type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_message_id: string;
  content: string;
  position: string;
  created_at: Date;
};
export class Conversations {
  constructor(private pool: pg.Pool) {}
  private async transaction<T>(
    exp: number,
    action: (client: pg.PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    let discard = false;
    let deadlineBound = false;
    let committed = false;
    let released = false;
    try {
      checkExpiry(exp);
      await client.query('BEGIN');
      // Server-side limits cancel blocked statements before a connection can be reused.
      await client.query(
        "SET LOCAL statement_timeout = '1800ms'; SET LOCAL lock_timeout = '1600ms'",
      );
      checkExpiry(exp);
      const result = await action(client);
      checkExpiry(exp);
      // Bound COMMIT itself by the remaining JWT lifetime, including deferred triggers.
      const remaining = Math.min(1800, exp * 1000 - Date.now() - 10);
      if (remaining <= 0) throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticação necessária.');
      deadlineBound = remaining < 1800;
      await client.query("SELECT set_config('statement_timeout', $1, true)", [
        String(Math.max(1, remaining)),
      ]);
      // Run deferred constraint triggers while the timeout is still active; PostgreSQL
      // does not reliably cancel them when they execute as part of COMMIT.
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
      checkExpiry(exp);
      await client.query('COMMIT');
      committed = true;
      checkExpiry(exp);
      return result;
    } catch (error) {
      discard = true;
      if (/query read timeout/i.test(String((error as Error)?.message))) {
        // node-postgres may report its client timer while SQL is still running.
        // Destroy this connection instead of queueing a rollback or reusing it.
        client.release(true);
        released = true;
      } else if (!committed) {
        try {
          await client.query('ROLLBACK');
        } catch {
          discard = true;
        }
      }
      if (deadlineBound && (error as { code?: string }).code === '57014') {
        const delay = exp * 1000 - Date.now();
        if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      }
      checkExpiry(exp);
      throw error;
    } finally {
      if (!released) client.release(discard);
    }
  }
  async send(
    user: string,
    input: SendMessage,
    exp: number,
  ): Promise<{ message: Message; participants: string[] }> {
    return this.transaction(exp, async (client) => {
      // Serialize the sender's idempotency key before locking any conversation.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        user + ':' + input.clientMessageId,
      ]);
      checkExpiry(exp);
      const conversation = await client.query<{ type: string; member: boolean }>(
        `SELECT c.type, EXISTS(SELECT 1 FROM chat.conversation_members WHERE conversation_id=c.id AND user_id=$2) AS member FROM chat.conversations c WHERE c.id=$1`,
        [input.conversationId, user],
      );
      checkExpiry(exp);
      if (!conversation.rowCount) throw new HttpError(404, 'NOT_FOUND');
      if (!conversation.rows[0].member) throw new HttpError(403, 'FORBIDDEN');
      const existing = await client.query<MessageRow>(
        'SELECT * FROM chat.messages WHERE sender_id=$1 AND client_message_id=$2',
        [user, input.clientMessageId],
      );
      checkExpiry(exp);
      if (
        existing.rowCount &&
        (existing.rows[0].conversation_id !== input.conversationId ||
          existing.rows[0].content !== input.content)
      )
        throw new HttpError(409, 'CONFLICT');
      let row = existing.rows[0];
      if (!row) {
        const position = await client.query<{ position: string }>(
          'UPDATE chat.conversations SET next_position=next_position+1 WHERE id=$1 RETURNING next_position-1 AS position',
          [input.conversationId],
        );
        checkExpiry(exp);
        const inserted = await client.query<MessageRow>(
          'INSERT INTO chat.messages(id,conversation_id,sender_id,client_message_id,content,position) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
          [
            randomUUID(),
            input.conversationId,
            user,
            input.clientMessageId,
            input.content,
            position.rows[0].position,
          ],
        );
        checkExpiry(exp);
        row = inserted.rows[0];
      }
      const members = await client.query<{ user_id: string }>(
        'SELECT user_id FROM chat.conversation_members WHERE conversation_id=$1 ORDER BY user_id',
        [input.conversationId],
      );
      checkExpiry(exp);
      return {
        message: {
          id: row.id,
          conversationId: row.conversation_id,
          senderId: row.sender_id,
          clientMessageId: row.client_message_id,
          content: row.content,
          position: row.position,
          createdAt: row.created_at.toISOString(),
        },
        participants: members.rows.map((r) => r.user_id),
      };
    });
  }
  async create(
    input: { type: 'private'; ids: string[] } | { type: 'group'; ids: string[]; name: string },
    exp: number,
  ): Promise<{ created: boolean; conversation: Conversation }> {
    return this.transaction(exp, async (client) => {
      const ids = input.ids;
      const id = randomUUID();
      if (input.type === 'group') {
        const inserted = await client.query<Omit<ConversationRow, 'participants'>>(
          "INSERT INTO chat.conversations(id,type,name) VALUES ($1,'group',$2) RETURNING id,type,name,created_at",
          [id, input.name],
        );
        checkExpiry(exp);
        await client.query(
          'INSERT INTO chat.conversation_members(conversation_id,user_id) SELECT $1, unnest($2::uuid[])',
          [id, ids],
        );
        checkExpiry(exp);
        return {
          created: true,
          conversation: this.conversation({ ...inserted.rows[0], participants: ids }),
        };
      }
      const inserted = await client.query(
        `INSERT INTO chat.conversations(id,type,private_low,private_high) VALUES ($1,'private',$2,$3) ON CONFLICT (private_low,private_high) DO NOTHING RETURNING id`,
        [id, ...ids],
      );
      checkExpiry(exp);
      if (inserted.rowCount) {
        await client.query(
          'INSERT INTO chat.conversation_members(conversation_id,user_id) SELECT $1, unnest($2::uuid[])',
          [id, ids],
        );
        checkExpiry(exp);
      }
      const result = await client.query<ConversationRow>(
        `SELECT c.id,c.type,c.name,c.created_at, ARRAY(SELECT m.user_id FROM chat.conversation_members m WHERE m.conversation_id=c.id ORDER BY m.user_id) AS participants FROM chat.conversations c WHERE c.private_low=$1 AND c.private_high=$2`,
        ids,
      );
      checkExpiry(exp);
      return { created: !!inserted.rowCount, conversation: this.conversation(result.rows[0]) };
    });
  }
  private conversation(row: ConversationRow): Conversation {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      participantIds: row.participants,
      createdAt: row.created_at.toISOString(),
    };
  }
  async list(
    user: string,
    limit: number,
    after: string | null,
    exp: number,
  ): Promise<ConversationPage> {
    return this.transaction(exp, async (client) => {
      const result = await client.query<ConversationRow>(
        `SELECT c.id,c.type,c.name,c.created_at, ARRAY(SELECT m.user_id FROM chat.conversation_members m WHERE m.conversation_id=c.id ORDER BY m.user_id) AS participants FROM chat.conversation_members own JOIN chat.conversations c ON c.id=own.conversation_id WHERE own.user_id=$1 AND ($2::uuid IS NULL OR c.id>$2) ORDER BY c.id LIMIT $3`,
        [user, after, limit + 1],
      );
      checkExpiry(exp);
      const items = result.rows.slice(0, limit).map((row) => this.conversation(row));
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
    return this.transaction(exp, async (client) => {
      const conversation = await client.query<{ member: boolean }>(
        'SELECT EXISTS(SELECT 1 FROM chat.conversation_members WHERE conversation_id=$1 AND user_id=$2) AS member FROM chat.conversations WHERE id=$1',
        [id, user],
      );
      checkExpiry(exp);
      if (!conversation.rowCount) throw new HttpError(404, 'NOT_FOUND');
      if (!conversation.rows[0].member) throw new HttpError(403, 'FORBIDDEN');
      const result = await client.query<MessageRow>(
        'SELECT id,conversation_id,sender_id,client_message_id,content,position,created_at FROM chat.messages WHERE conversation_id=$1 AND position>$2::bigint ORDER BY position LIMIT $3',
        [id, after, limit + 1],
      );
      checkExpiry(exp);
      const items = result.rows.slice(0, limit).map((r) => ({
        id: r.id,
        conversationId: r.conversation_id,
        senderId: r.sender_id,
        clientMessageId: r.client_message_id,
        content: r.content,
        position: r.position,
        createdAt: r.created_at.toISOString(),
      }));
      return { items, nextCursor: result.rows.length > limit ? items.at(-1)!.position : null };
    });
  }
}
