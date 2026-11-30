CREATE TABLE IF NOT EXISTS pg_plugin_submission_logos (
  submission_id TEXT PRIMARY KEY NOT NULL REFERENCES pg_plugin_submissions(id) ON DELETE CASCADE,
  logo_data TEXT NOT NULL
);
