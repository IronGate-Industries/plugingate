CREATE TABLE IF NOT EXISTS pg_public_profiles (
  user_id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  public_email TEXT
);
