// July 2 at midnight in New York, exclusive.
export const FOUNDING_DEVELOPER_CUTOFF = '2027-07-02T04:00:00.000Z';

export async function isFoundingDeveloper(db, userId) {
  const submission = await db.prepare(`
    SELECT 1
    FROM pg_plugin_submissions AS submission
    JOIN pg_repositories AS repository ON repository.id = submission.repository_id
    WHERE repository.owner_user_id = ?
      AND submission.status = 'approved'
      AND julianday(submission.created_at) < julianday(?)
    LIMIT 1
  `).bind(userId, FOUNDING_DEVELOPER_CUTOFF).first();

  return submission !== null;
}
