ALTER TABLE pg_repository_file_commits ADD COLUMN previous_path TEXT;

CREATE TRIGGER IF NOT EXISTS pg_repo_commit_rename
AFTER INSERT ON pg_repository_file_commits
WHEN NEW.previous_path IS NOT NULL
BEGIN
  UPDATE pg_repository_files SET path=NEW.path,updated_at=NEW.created_at
  WHERE repository_id=NEW.repository_id AND path=NEW.previous_path;
END;
