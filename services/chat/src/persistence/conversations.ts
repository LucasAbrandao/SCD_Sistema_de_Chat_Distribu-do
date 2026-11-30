import type pg from 'pg';
import type { ConversationRow, MessageRow } from './rows.js';

export function lockAttempt(client: pg.PoolClient, user: string, attempt: string) {
  return client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    user + ':' + attempt,
  ]);
}
export function findSendConversation(client: pg.PoolClient, id: string, user: string) {
  return client.query<{ type: string; member: boolean }>(
    `SELECT c.type, EXISTS(SELECT 1 FROM chat.conversation_members WHERE conversation_id=c.id AND user_id=$2) AS member FROM chat.conversations c WHERE c.id=$1`,
    [id, user],
  );
}
export function findAttempt(client: pg.PoolClient, user: string, attempt: string) {
  return client.query<MessageRow>(
    'SELECT * FROM chat.messages WHERE sender_id=$1 AND client_message_id=$2',
    [user, attempt],
  );
}
export function allocatePosition(client: pg.PoolClient, id: string) {
  return client.query<{ position: string }>(
    'UPDATE chat.conversations SET next_position=next_position+1 WHERE id=$1 RETURNING next_position-1 AS position',
    [id],
  );
}
export function insertMessage(
  client: pg.PoolClient,
  id: string,
  conversationId: string,
  user: string,
  attempt: string,
  content: string,
  position: string,
) {
  return client.query<MessageRow>(
    'INSERT INTO chat.messages(id,conversation_id,sender_id,client_message_id,content,position) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [id, conversationId, user, attempt, content, position],
  );
}
export function findMembers(client: pg.PoolClient, id: string) {
  return client.query<{ user_id: string }>(
    'SELECT user_id FROM chat.conversation_members WHERE conversation_id=$1 ORDER BY user_id',
    [id],
  );
}
export function insertGroup(client: pg.PoolClient, id: string, name: string) {
  return client.query<Omit<ConversationRow, 'participants'>>(
    "INSERT INTO chat.conversations(id,type,name) VALUES ($1,'group',$2) RETURNING id,type,name,created_at",
    [id, name],
  );
}
export function insertMembers(client: pg.PoolClient, id: string, ids: string[]) {
  return client.query(
    'INSERT INTO chat.conversation_members(conversation_id,user_id) SELECT $1, unnest($2::uuid[])',
    [id, ids],
  );
}
export function insertPrivate(client: pg.PoolClient, id: string, ids: string[]) {
  return client.query(
    `INSERT INTO chat.conversations(id,type,private_low,private_high) VALUES ($1,'private',$2,$3) ON CONFLICT (private_low,private_high) DO NOTHING RETURNING id`,
    [id, ...ids],
  );
}
export function findPrivate(client: pg.PoolClient, ids: string[]) {
  return client.query<ConversationRow>(
    `SELECT c.id,c.type,c.name,c.created_at, ARRAY(SELECT m.user_id FROM chat.conversation_members m WHERE m.conversation_id=c.id ORDER BY m.user_id) AS participants FROM chat.conversations c WHERE c.private_low=$1 AND c.private_high=$2`,
    ids,
  );
}
export function listConversations(
  client: pg.PoolClient,
  user: string,
  after: string | null,
  limit: number,
) {
  return client.query<ConversationRow>(
    `SELECT c.id,c.type,c.name,c.created_at, ARRAY(SELECT m.user_id FROM chat.conversation_members m WHERE m.conversation_id=c.id ORDER BY m.user_id) AS participants FROM chat.conversation_members own JOIN chat.conversations c ON c.id=own.conversation_id WHERE own.user_id=$1 AND ($2::uuid IS NULL OR c.id>$2) ORDER BY c.id LIMIT $3`,
    [user, after, limit + 1],
  );
}
export function findHistoryConversation(client: pg.PoolClient, id: string, user: string) {
  return client.query<{ member: boolean }>(
    'SELECT EXISTS(SELECT 1 FROM chat.conversation_members WHERE conversation_id=$1 AND user_id=$2) AS member FROM chat.conversations WHERE id=$1',
    [id, user],
  );
}
export function listMessages(client: pg.PoolClient, id: string, after: string, limit: number) {
  return client.query<MessageRow>(
    'SELECT id,conversation_id,sender_id,client_message_id,content,position,created_at FROM chat.messages WHERE conversation_id=$1 AND position>$2::bigint ORDER BY position LIMIT $3',
    [id, after, limit + 1],
  );
}
