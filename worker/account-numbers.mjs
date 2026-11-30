export async function accountUser(env, number) {
  const row = await env.DB.prepare(
    'SELECT user_id FROM pg_account_numbers WHERE account_number = ?'
  ).bind(number).first();
  return row?.user_id ?? null;
}

async function findNumbers(db, userIds) {
  const { results } = await db.prepare(`
    SELECT user_id, account_number FROM pg_account_numbers
    WHERE user_id IN (SELECT value FROM json_each(?))
  `).bind(JSON.stringify(userIds)).all();
  return Object.fromEntries(results.map(row => [row.user_id, row.account_number]));
}

export async function accountNumbers(env, userIds) {
  const numbers = await findNumbers(env.DB, userIds);
  if (userIds.every(id => Object.hasOwn(numbers, id))) return numbers;

  const key = env.CLERK_SECRET_KEY;
  if (typeof key !== 'string' || !/^sk_(live|test)_[A-Za-z0-9_-]+$/.test(key)) {
    return numbers;
  }

  // Allocate numbers for every account in signup order, including unpublished accounts.
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const url = new URL('https://api.clerk.com/v1/users');
    url.search = new URLSearchParams({ order_by: '+created_at', limit, offset });
    const response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + key },
      redirect: 'error'
    });
    if (!response.ok) {
      console.warn('Clerk account list returned HTTP', response.status);
      throw new Error('Clerk account list unavailable.');
    }
    const users = await response.json();
    if (!Array.isArray(users) || users.some(user => !/^user_[a-zA-Z0-9]+$/.test(user.id))) {
      throw new Error('Unexpected Clerk account list.');
    }
    if (users.length) {
      await env.DB.prepare(`
        INSERT INTO pg_account_numbers (user_id)
        SELECT incoming.value FROM json_each(?) AS incoming
        WHERE NOT EXISTS (
          SELECT 1 FROM pg_account_numbers WHERE user_id = incoming.value
        )
        ORDER BY incoming.key
      `).bind(JSON.stringify(users.map(user => user.id))).run();
    }
    const synced = await findNumbers(env.DB, userIds);
    if (users.length < limit || userIds.every(id => Object.hasOwn(synced, id))) return synced;
  }
}
