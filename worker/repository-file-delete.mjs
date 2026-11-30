export async function deleteRepositoryFile(req, db, uid, { checkRepositoryModeration, body, str, fail, json }) {
  const id = new URL(req.url).searchParams.get('repositoryId');
  if (!id || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) fail(400, 'Invalid repository ID.');
  await checkRepositoryModeration(db, id, uid, true);

  const input = await body(req);
  const path = str(input.path, 'File path', 200);
  if (!Number.isSafeInteger(input.revision) || input.revision < 0) {
    fail(400, 'Reopen the file before deleting it.');
  }

  // The existing removal trigger deletes the file in the same transaction as its commit.
  const deleted = await db.prepare(`
    INSERT INTO pg_repository_file_commits
      (repository_id, path, actor_user_id, action, message, content, created_at, removed)
    SELECT r.id, f.path, r.owner_user_id, 'edit', ?, '', ?, 1
    FROM pg_repository_files f JOIN pg_repositories r ON r.id = f.repository_id
    WHERE r.id = ? AND f.path = ? AND r.owner_user_id = ?
      AND NOT EXISTS (SELECT 1 FROM pg_repository_entry_paths WHERE language = r.language AND path = f.path)
      AND NOT EXISTS (SELECT 1 FROM pg_repository_current_moderation WHERE repository_id = r.id AND status <> 'active')
      AND COALESCE((SELECT MAX(revision) FROM pg_repository_file_commits
        WHERE repository_id = r.id AND path = f.path), 0) = ?
    RETURNING revision
  `).bind(('Deleted ' + path).slice(0, 160), new Date().toISOString(), id, path, uid, input.revision).first();

  if (!deleted) fail(409, 'This file changed, was removed, or is the required root entry file.');
  return json(req, { revision: deleted.revision });
}
