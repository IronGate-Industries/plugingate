ALTER TABLE pg_repository_file_commits ADD COLUMN removed INTEGER NOT NULL DEFAULT 0 CHECK(removed IN (0,1));

CREATE TRIGGER IF NOT EXISTS pg_ironc_remove_file
AFTER INSERT ON pg_repository_file_commits WHEN NEW.removed=1
BEGIN
  DELETE FROM pg_repository_files WHERE repository_id=NEW.repository_id AND path=NEW.path;
END;
-- IronC desktop commits and repository imports are applied in the same transaction as their receipt.
CREATE TABLE IF NOT EXISTS pg_ironc_transfers (
    id TEXT PRIMARY KEY NOT NULL,
    repository_id TEXT NOT NULL,
    owner_user_id TEXT NOT NULL,
    operation TEXT NOT NULL CHECK(operation IN ('commit','import')),
    request_hash TEXT NOT NULL,
    file_changes TEXT NOT NULL,
    message TEXT NOT NULL,
    name TEXT,
    language TEXT,
    created_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS pg_ironc_commit_files
AFTER INSERT ON pg_ironc_transfers WHEN NEW.operation='commit'
BEGIN
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM pg_repositories r WHERE r.id=NEW.repository_id AND r.owner_user_id=NEW.owner_user_id)
    OR EXISTS (SELECT 1 FROM pg_repository_current_moderation m WHERE m.repository_id=NEW.repository_id AND m.status<>'active')
    THEN RAISE(ABORT,'PG_REPOSITORY_RESTRICTED') END;

  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.file_changes) c
    LEFT JOIN pg_repository_files f ON f.repository_id=NEW.repository_id AND f.path=c.value->>'$.path'
    WHERE (c.value->>'$.revision' IS NULL AND EXISTS (
      SELECT 1 FROM pg_repository_files p WHERE p.repository_id=NEW.repository_id AND (lower(p.path)=lower(c.value->>'$.path')
        OR instr(lower(p.path),lower(c.value->>'$.path')||'/')=1
        OR instr(lower(c.value->>'$.path'),lower(p.path)||'/')=1)))
      OR (c.value->>'$.revision' IS NOT NULL AND (f.path IS NULL OR
          COALESCE((SELECT MAX(revision) FROM pg_repository_file_commits v WHERE v.repository_id=f.repository_id AND v.path=f.path),0)
          <> c.value->>'$.revision'))
  ) THEN RAISE(ABORT,'PG_IRONC_STALE') END;

  SELECT CASE WHEN
    (SELECT COUNT(*) FROM pg_repository_files WHERE repository_id=NEW.repository_id)
    + (SELECT COUNT(*) FROM json_each(NEW.file_changes) c WHERE c.value->>'$.revision' IS NULL) > 101
    THEN RAISE(ABORT,'PG_IRONC_FILE_LIMIT') END;

  INSERT INTO pg_repository_files(repository_id,path,content,updated_at)
  SELECT NEW.repository_id,c.value->>'$.path',c.value->>'$.content',NEW.created_at
  FROM json_each(NEW.file_changes) c WHERE c.value->>'$.revision' IS NULL;

  INSERT INTO pg_repository_file_commits(repository_id,path,actor_user_id,action,message,content,created_at,removed)
  SELECT NEW.repository_id,c.value->>'$.path',NEW.owner_user_id,'edit',NEW.message,COALESCE(c.value->>'$.content',''),NEW.created_at,(c.value->>'$.content' IS NULL)
  FROM json_each(NEW.file_changes) c WHERE c.value->>'$.revision' IS NOT NULL;

  UPDATE pg_ironc_transfers SET file_changes='[]' WHERE id=NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS pg_ironc_import_project
AFTER INSERT ON pg_ironc_transfers WHEN NEW.operation='import'
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM pg_repository_entry_paths e JOIN json_each(NEW.file_changes) c
    WHERE e.language=NEW.language AND c.value->>'$.path'<>e.path
      AND (lower(c.value->>'$.path')=lower(e.path)
        OR instr(lower(c.value->>'$.path'),lower(e.path)||'/')=1
        OR instr(lower(e.path),lower(c.value->>'$.path')||'/')=1)
  ) THEN RAISE(ABORT,'PG_IRONC_ENTRY_CONFLICT') END;
  INSERT INTO pg_repositories(id,owner_user_id,name,language,created_at)
  VALUES(NEW.repository_id,NEW.owner_user_id,NEW.name,NEW.language,NEW.created_at);

  INSERT INTO pg_repository_files(repository_id,path,content,updated_at)
  SELECT NEW.repository_id,c.value->>'$.path',c.value->>'$.content',NEW.created_at
  FROM json_each(NEW.file_changes) c
  WHERE NOT EXISTS (SELECT 1 FROM pg_repository_files f WHERE f.repository_id=NEW.repository_id AND f.path=c.value->>'$.path');

  INSERT INTO pg_repository_file_commits(repository_id,path,actor_user_id,action,message,content,created_at)
  SELECT NEW.repository_id,c.value->>'$.path',NEW.owner_user_id,'edit','Import ' || (c.value->>'$.path'),c.value->>'$.content',NEW.created_at
  FROM json_each(NEW.file_changes) c
  JOIN pg_repository_entry_paths e ON e.language=NEW.language AND e.path=c.value->>'$.path'
  WHERE c.value->>'$.content' <> '';

  UPDATE pg_ironc_transfers SET file_changes='[]' WHERE id=NEW.id;
END;
