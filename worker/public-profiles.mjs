import { isFoundingDeveloper } from './founding-developer.mjs';

const USERNAME = /^[a-z0-9][a-z0-9_-]{2,31}$/;
const SEARCH = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const EMAIL = /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

export async function handlePublicProfiles(req, env, { authenticate, json, fail }) {
  const url = new URL(req.url);
  const db = env.DB;

  if (url.pathname === '/v1/profiles' && req.method === 'GET') {
    const username = url.searchParams.get('username');
    const number = url.searchParams.get('accountNumber');
    if (number !== null) {
      const accountNumber = Number(number);
      if (!/^[1-9][0-9]*$/.test(number) || !Number.isSafeInteger(accountNumber)) fail(400, 'Invalid account number.');
      let userId = await env.IRONC_AUTH.publicProfileAccountUser(accountNumber);
      if (!userId && accountNumber === 1) {
        // Initialize the signup-order ledger if the first numbered URL is opened before any profile is published.
        await env.IRONC_AUTH.publicProfileAccountNumbers(['']);
        userId = await env.IRONC_AUTH.publicProfileAccountUser(accountNumber);
      }
      const row = userId ? await db.prepare(
        'SELECT user_id, username, public_email FROM pg_public_profiles WHERE user_id = ?'
      ).bind(userId).first() : null;
      return publicProfile(req, db, row, accountNumber, { json, fail });
    }
    if (username !== null) {
      const handle = username.toLowerCase();
      if (!USERNAME.test(handle)) fail(400, 'Invalid username.');
      const row = await db.prepare(
        'SELECT user_id, username, public_email FROM pg_public_profiles WHERE username = ?'
      ).bind(handle).first();
      const numbers = row ? await resolveNumbers(env, [row.user_id]) : {};
      return publicProfile(req, db, row, numbers[row?.user_id], { json, fail });
    }

    const query = (url.searchParams.get('q') || '').trim().toLowerCase();
    if (!query) return json(req, { profiles: [] });
    if (!SEARCH.test(query)) fail(400, 'Search by username.');
    const { results } = await db.prepare(
      'SELECT user_id, username FROM pg_public_profiles WHERE username GLOB ? ORDER BY username LIMIT 20'
    ).bind(query + '*').all();
    const numbers = await resolveNumbers(env, results.map(row => row.user_id));
    return json(req, { profiles: results.map(row => ({
      username: row.username, accountNumber: numbers[row.user_id]
    })) });
  }

  if (url.pathname !== '/v1/profile-settings') fail(405, 'Method not allowed.');
  const userId = await authenticate(req, env);
  if (req.method === 'GET') {
    const row = await db.prepare(
      'SELECT username, public_email AS publicEmail FROM pg_public_profiles WHERE user_id = ?'
    ).bind(userId).first();
    const numbers = row ? await resolveNumbers(env, [userId]) : {};
    return json(req, { profile: row ? { ...row, accountNumber: numbers[userId] } : null });
  }
  if (req.method === 'DELETE') {
    await db.prepare('DELETE FROM pg_public_profiles WHERE user_id = ?').bind(userId).run();
    return json(req, { profile: null });
  }
  if (req.method !== 'PUT') fail(405, 'Method not allowed.');
  const payload = await req.json().catch(() => null);
  const username = typeof payload?.username === 'string' ? payload.username.trim().toLowerCase() : '';
  const publicEmail = typeof payload?.publicEmail === 'string' ? payload.publicEmail.trim() : '';
  if (!USERNAME.test(username)) fail(400, 'Use 3–32 letters, numbers, underscores or hyphens, starting with a letter or number.');
  if (publicEmail && (publicEmail.length > 254 || !EMAIL.test(publicEmail))) fail(400, 'Enter a valid public email address.');
  try {
    await db.prepare(`
      INSERT INTO pg_public_profiles (user_id, username, public_email) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, public_email = excluded.public_email
    `).bind(userId, username, publicEmail || null).run();
  } catch (error) {
    if (String(error).includes('UNIQUE constraint failed: pg_public_profiles.username')) fail(409, 'That username is already in use.');
    throw error;
  }
  const numbers = await resolveNumbers(env, [userId]);
  return json(req, { profile: { username, publicEmail: publicEmail || null, accountNumber: numbers[userId] } });
}

async function resolveNumbers(env, userIds) {
  if (!userIds.length) return {};
  try {
    return await env.IRONC_AUTH.publicProfileAccountNumbers(userIds);
  } catch {
    // Username links remain usable during an account-directory outage.
    return {};
  }
}

async function publicProfile(req, db, row, accountNumber, { json, fail }) {
  if (!row) fail(404, 'Profile unavailable.');
  return json(req, { profile: {
    username: row.username,
    publicEmail: row.public_email,
    accountNumber,
    badges: await isFoundingDeveloper(db, row.user_id) ? ['Founding Developer'] : []
  } });
}
