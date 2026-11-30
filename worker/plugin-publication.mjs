const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const MAX_LOGO_BYTES = 1024 * 1024;
const MAX_PUBLICATION_BODY = Math.ceil(MAX_LOGO_BYTES / 3) * 4 + 8 * 1024;

export function validateLogo(value, fail) {
  if (value == null || value === '') return null;
  const match = typeof value === 'string' && value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match || match[2].length > Math.ceil(MAX_LOGO_BYTES / 3) * 4) fail(400, 'Choose a PNG, JPEG, or WebP logo up to 1 MB.');
  let bytes;
  try {
    bytes = atob(match[2]);
  } catch {
    fail(400, 'Invalid logo encoding.');
  }
  const type = match[1];
  const valid = type === 'png' ? bytes.startsWith('\x89PNG\r\n\x1a\n')
    : type === 'jpeg' ? bytes.startsWith('\xff\xd8\xff')
    : bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP';
  if (!valid || bytes.length > MAX_LOGO_BYTES) fail(400, 'Invalid logo.');
  return value;
}

export async function publishPlugin(req, env, uid, { checkRepositoryModeration, fail, json, body, intendedApp: clientApp }) {
  const id = new URL(req.url).searchParams.get('repositoryId');
  if (!id || !ID.test(id)) fail(400, 'Invalid repository ID.');
  if (!['GET', 'POST'].includes(req.method)) fail(405, 'Method not allowed.');
  const db = env.DB;
  const writing = req.method === 'POST';
  await checkRepositoryModeration(db, id, uid, writing);
  const jarPath = 'plugin-jars/v1/' + id.toLowerCase() + '/package.jar';

  if (!writing) {
    const { results } = await db.prepare(`
      SELECT id, status, entry_path, created_at, intended_app FROM pg_plugin_submissions
      WHERE repository_id = ? ORDER BY created_at DESC, id DESC LIMIT 20
    `).bind(id).all();
    const entry = await db.prepare(`
      SELECT p.path FROM pg_repositories r JOIN pg_repository_entry_paths p ON p.language = r.language
      WHERE r.id = ? AND r.owner_user_id = ?
    `).bind(id, uid).first();
    return json(req, { submissions: results, entry_path: entry?.path ?? null });
  }

  const input = req.body ? await body(req, MAX_PUBLICATION_BODY) : {};
  const name = input.name === undefined ? null : typeof input.name === 'string' ? input.name.trim() : '';
  const description = input.description === undefined ? null : typeof input.description === 'string' ? input.description.trim() : '';
  if (name !== null && (!name || name.length > 100)) fail(400, 'Enter a plugin name up to 100 characters.');
  if (description !== null && (!description || description.length > 500)) fail(400, 'Enter a plugin description up to 500 characters.');
  const intendedApp = clientApp ?? (typeof input.intendedApp === 'string' ? input.intendedApp.trim() : '');
  if (!intendedApp || intendedApp.length > 80 || /[\x00-\x1f\x7f]/.test(intendedApp)) {
    fail(400, 'Specify the intended app in 80 characters or fewer.');
  }
  const logo = validateLogo(input.logo, fail);

  const submissionId = crypto.randomUUID();
  const storedJar = await env.DOCUMENTS?.get(jarPath);
  const jar = storedJar?.size ? storedJar : null;
  const snapshotKey = jar ? 'plugin-submissions/v1/' + submissionId + '/package.jar' : null;
  if (jar) {
    await env.DOCUMENTS.put(snapshotKey, await jar.arrayBuffer(), {
      httpMetadata: { contentType: 'application/java-archive' },
      customMetadata: { name: jar.customMetadata?.name || 'package.jar' }
    });
  }

  let submission;
  try {
    const insert = db.prepare(`
      INSERT INTO pg_plugin_submissions
        (id, repository_id, name, description, language, entry_path, source_json, created_at, jar_key, intended_app)
      SELECT ?, r.id, COALESCE(?, r.name), COALESCE(?, r.description),
        CASE WHEN ? IS NULL THEN r.language ELSE 'Java' END,
        CASE WHEN ? IS NULL THEN p.path ELSE ? END,
        (SELECT json_group_array(json_object('path', f.path, 'content', f.content))
         FROM pg_repository_files f WHERE f.repository_id = r.id), ?, ?, ?
      FROM pg_repositories r
      LEFT JOIN pg_repository_entry_paths p ON p.language = r.language
      LEFT JOIN pg_repository_files e ON e.repository_id = r.id AND e.path = p.path
      WHERE r.id = ? AND r.owner_user_id = ?
        AND (? IS NOT NULL OR (r.language <> 'Other' AND trim(e.content) <> ''))
        AND NOT EXISTS (SELECT 1 FROM pg_repository_current_moderation m
          WHERE m.repository_id = r.id AND m.status <> 'active')
      ON CONFLICT(repository_id) WHERE status = 'under_review' DO NOTHING
      RETURNING id, status, entry_path, created_at, intended_app
    `).bind(submissionId, name, description, snapshotKey, snapshotKey, jar?.customMetadata?.name || 'package.jar',
      new Date().toISOString(), snapshotKey, intendedApp, id, uid, snapshotKey);
    if (logo) {
      // Keep logos separate from source snapshots so each row fits within D1's row limit.
      const [result] = await db.batch([
        insert,
        db.prepare(`
          INSERT INTO pg_plugin_submission_logos (submission_id, logo_data)
          SELECT id, ? FROM pg_plugin_submissions WHERE id = ?
        `).bind(logo, submissionId)
      ]);
      submission = result.results[0];
    } else {
      submission = await insert.first();
    }
  } catch (error) {
    if (snapshotKey) await env.DOCUMENTS.delete(snapshotKey).catch(() => console.warn('Could not clean up plugin package.'));
    throw error;
  }
  if (!submission) {
    if (snapshotKey) await env.DOCUMENTS.delete(snapshotKey).catch(() => console.warn('Could not clean up plugin package.'));
    fail(409, 'Finish any pending review and upload a JAR or add code to the supported root entry file.');
  }
  return json(req, { submission }, 201);
}
