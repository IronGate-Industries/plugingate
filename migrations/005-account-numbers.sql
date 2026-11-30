-- Apply to the ironc-auth database. Keep assignments even if an account is deleted.
CREATE TABLE IF NOT EXISTS pg_account_numbers (
  account_number INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE
);
