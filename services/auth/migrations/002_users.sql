CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  username varchar(32) COLLATE "C" NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,32}$'),
  password_hash text NOT NULL
);
