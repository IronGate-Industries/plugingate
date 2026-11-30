-- Branches are snapshots of repository text files. Main retains the existing file history.
CREATE TABLE IF NOT EXISTS pg_collab_main_heads (
  repository_id TEXT PRIMARY KEY REFERENCES pg_repositories(id),
  epoch INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS pg_collab_members (
  repository_id TEXT NOT NULL REFERENCES pg_repositories(id),
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('read','write','review')),
  accepted INTEGER NOT NULL DEFAULT 0 CHECK(accepted IN (0,1)),
  PRIMARY KEY(repository_id,user_id)
);
CREATE INDEX IF NOT EXISTS pg_collab_members_user ON pg_collab_members(user_id,accepted);
CREATE TABLE IF NOT EXISTS pg_collab_protection (
  repository_id TEXT PRIMARY KEY REFERENCES pg_repositories(id),
  approvals INTEGER NOT NULL CHECK(approvals BETWEEN 0 AND 3)
);
CREATE TABLE IF NOT EXISTS pg_collab_branches (
  repository_id TEXT NOT NULL REFERENCES pg_repositories(id),
  name TEXT NOT NULL,
  head INTEGER NOT NULL DEFAULT 1,
  base_json TEXT NOT NULL,
  files_json TEXT NOT NULL,
  PRIMARY KEY(repository_id,name)
);
CREATE TABLE IF NOT EXISTS pg_collab_prs (
  id TEXT PRIMARY KEY,
  repository_id TEXT NOT NULL REFERENCES pg_repositories(id),
  branch TEXT NOT NULL,
  author TEXT NOT NULL,
  title TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','merged','closed')),
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS pg_collab_open_pr ON pg_collab_prs(repository_id,branch) WHERE state='open';
CREATE TABLE IF NOT EXISTS pg_collab_reviews (
  pr_id TEXT NOT NULL REFERENCES pg_collab_prs(id),
  reviewer TEXT NOT NULL,
  branch_head INTEGER NOT NULL,
  main_epoch INTEGER NOT NULL,
  PRIMARY KEY(pr_id,reviewer)
);
CREATE TABLE IF NOT EXISTS pg_collab_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pr_id TEXT NOT NULL REFERENCES pg_collab_prs(id),
  author TEXT NOT NULL,
  branch_head INTEGER NOT NULL,
  path TEXT NOT NULL,
  line INTEGER NOT NULL CHECK(line>0),
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pg_collab_comments_pr ON pg_collab_comments(pr_id,id);
CREATE TABLE IF NOT EXISTS pg_collab_merges (
  pr_id TEXT PRIMARY KEY REFERENCES pg_collab_prs(id),
  repository_id TEXT NOT NULL REFERENCES pg_repositories(id),
  actor TEXT NOT NULL,
  branch_head INTEGER NOT NULL,
  main_epoch INTEGER NOT NULL,
  files_json TEXT NOT NULL,
  applying INTEGER NOT NULL DEFAULT 1 CHECK(applying IN (0,1)),
  created_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS pg_collab_main_insert AFTER INSERT ON pg_repository_files BEGIN
  INSERT INTO pg_collab_main_heads VALUES(NEW.repository_id,1)
  ON CONFLICT(repository_id) DO UPDATE SET epoch=epoch+1;
END;
CREATE TRIGGER IF NOT EXISTS pg_collab_main_update AFTER UPDATE ON pg_repository_files BEGIN
  INSERT INTO pg_collab_main_heads VALUES(NEW.repository_id,1)
  ON CONFLICT(repository_id) DO UPDATE SET epoch=epoch+1;
END;
CREATE TRIGGER IF NOT EXISTS pg_collab_main_delete AFTER DELETE ON pg_repository_files BEGIN
  INSERT INTO pg_collab_main_heads VALUES(OLD.repository_id,1)
  ON CONFLICT(repository_id) DO UPDATE SET epoch=epoch+1;
END;

CREATE TRIGGER IF NOT EXISTS pg_collab_apply_merge AFTER INSERT ON pg_collab_merges BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM pg_collab_prs p
    JOIN pg_repositories r ON r.id=p.repository_id AND r.owner_user_id=NEW.actor
    JOIN pg_collab_branches b ON b.repository_id=p.repository_id AND b.name=p.branch AND b.head=NEW.branch_head
    WHERE p.id=NEW.pr_id AND p.repository_id=NEW.repository_id AND p.state='open'
      AND COALESCE((SELECT epoch FROM pg_collab_main_heads WHERE repository_id=r.id),0)=NEW.main_epoch
      AND NOT EXISTS (SELECT 1 FROM pg_repository_current_moderation m WHERE m.repository_id=r.id AND m.status<>'active')
      AND (SELECT COUNT(*) FROM pg_collab_reviews v WHERE v.pr_id=p.id AND v.reviewer<>p.author
        AND v.branch_head=NEW.branch_head AND v.main_epoch=NEW.main_epoch
        AND (v.reviewer=r.owner_user_id OR EXISTS (SELECT 1 FROM pg_collab_members m
          WHERE m.repository_id=r.id AND m.user_id=v.reviewer AND m.accepted=1 AND m.role='review')))
        >= COALESCE((SELECT approvals FROM pg_collab_protection WHERE repository_id=r.id),0)
  ) THEN RAISE(ABORT,'PG_COLLAB_MERGE_STALE') END;

  INSERT INTO pg_repository_file_commits(repository_id,path,actor_user_id,action,message,content,created_at,removed)
  SELECT f.repository_id,f.path,NEW.actor,'edit','Merge pull request '||NEW.pr_id,
    COALESCE(j.value->>'$.content',''),NEW.created_at,(j.key IS NULL)
  FROM pg_repository_files f LEFT JOIN json_each(NEW.files_json) j ON j.value->>'$.path'=f.path
  WHERE f.repository_id=NEW.repository_id AND (j.key IS NULL OR f.content<>j.value->>'$.content');

  INSERT INTO pg_repository_files(repository_id,path,content,updated_at)
  SELECT NEW.repository_id,j.value->>'$.path',j.value->>'$.content',NEW.created_at FROM json_each(NEW.files_json) j
  WHERE NOT EXISTS (SELECT 1 FROM pg_repository_files f WHERE f.repository_id=NEW.repository_id AND f.path=j.value->>'$.path');

  UPDATE pg_collab_branches SET base_json=NEW.files_json,files_json=NEW.files_json,head=head+1
  WHERE repository_id=NEW.repository_id AND name=(SELECT branch FROM pg_collab_prs WHERE id=NEW.pr_id);
  UPDATE pg_collab_prs SET state='merged' WHERE id=NEW.pr_id;
  UPDATE pg_collab_merges SET applying=0,files_json='[]' WHERE pr_id=NEW.pr_id;
END;
CREATE TRIGGER IF NOT EXISTS pg_collab_protect_insert BEFORE INSERT ON pg_repository_files
WHEN EXISTS (SELECT 1 FROM pg_collab_protection WHERE repository_id=NEW.repository_id AND approvals>0)
 AND NOT EXISTS (SELECT 1 FROM pg_collab_merges WHERE repository_id=NEW.repository_id AND applying=1)
BEGIN
  SELECT RAISE(ABORT,'PG_COLLAB_PROTECTED_MAIN');
END;

CREATE TRIGGER IF NOT EXISTS pg_collab_protect_update BEFORE UPDATE ON pg_repository_files
WHEN EXISTS (SELECT 1 FROM pg_collab_protection WHERE repository_id=NEW.repository_id AND approvals>0)
 AND NOT EXISTS (SELECT 1 FROM pg_collab_merges WHERE repository_id=NEW.repository_id AND applying=1)
BEGIN
  SELECT RAISE(ABORT,'PG_COLLAB_PROTECTED_MAIN');
END;

CREATE TRIGGER IF NOT EXISTS pg_collab_protect_delete BEFORE DELETE ON pg_repository_files
WHEN EXISTS (SELECT 1 FROM pg_collab_protection WHERE repository_id=OLD.repository_id AND approvals>0)
 AND NOT EXISTS (SELECT 1 FROM pg_collab_merges WHERE repository_id=OLD.repository_id AND applying=1)
BEGIN
  SELECT RAISE(ABORT,'PG_COLLAB_PROTECTED_MAIN');
END;
