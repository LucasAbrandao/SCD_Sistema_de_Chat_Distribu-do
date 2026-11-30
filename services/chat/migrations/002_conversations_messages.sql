CREATE TABLE chat.conversations (
  id uuid PRIMARY KEY, type text NOT NULL CHECK (type IN ('private','group')),
  name text, created_at timestamptz NOT NULL DEFAULT now(),
  next_position bigint NOT NULL DEFAULT 1 CHECK (next_position > 0),
  private_low uuid, private_high uuid,
  UNIQUE (private_low, private_high),
  CHECK ((type = 'private' AND name IS NULL AND private_low IS NOT NULL AND private_high IS NOT NULL AND private_low < private_high)
    OR (type = 'group' AND name IS NOT NULL AND length(btrim(name)) BETWEEN 1 AND 100 AND private_low IS NULL AND private_high IS NULL))
);
CREATE TABLE chat.conversation_members (
  conversation_id uuid NOT NULL REFERENCES chat.conversations(id), user_id uuid NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX conversation_members_user ON chat.conversation_members (user_id, conversation_id);
CREATE TABLE chat.messages (
  id uuid PRIMARY KEY, conversation_id uuid NOT NULL, sender_id uuid NOT NULL,
  client_message_id uuid NOT NULL, content text NOT NULL CHECK (length(content) BETWEEN 1 AND 4000 AND length(btrim(content)) > 0),
  position bigint NOT NULL CHECK (position > 0), created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, sender_id) REFERENCES chat.conversation_members(conversation_id, user_id),
  UNIQUE (conversation_id, position), UNIQUE (sender_id, client_message_id)
);
