import type { Conversation, Message } from '@scd/contracts';
export type ConversationRow = {
  id: string;
  type: 'private' | 'group';
  name: string | null;
  created_at: Date;
  participants: string[];
};
export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_message_id: string;
  content: string;
  position: string;
  created_at: Date;
};

export function mapConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    participantIds: row.participants,
    createdAt: row.created_at.toISOString(),
  };
}
export function mapMessage(row: MessageRow): Message {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    clientMessageId: row.client_message_id,
    content: row.content,
    position: row.position,
    createdAt: row.created_at.toISOString(),
  };
}
