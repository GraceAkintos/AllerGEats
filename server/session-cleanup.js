// Expired logins and email links stop working as soon as they expire (every lookup checks
// expires_at), but the rows stay in the database. This removes them once an hour.

const TABLES = ['auth_sessions', 'password_reset_tokens', 'email_verification_tokens'];
const HOUR = 60 * 60 * 1000;

// Returns how many rows were removed from each table.
async function deleteExpired(db, now = new Date()) {
  const removed = {};
  for (const table of TABLES) {
    try {
      const [result] = await db.execute(`DELETE FROM ${table} WHERE expires_at <= ?`, [now]);
      removed[table] = result.affectedRows ?? 0;
    } catch (error) {
      if (error.code !== 'ER_NO_SUCH_TABLE') throw error; // not created yet: nothing to clean
      removed[table] = 0;
    }
  }
  return removed;
}

function startSessionCleanup(db, { intervalMs = HOUR } = {}) {
  const run = () => deleteExpired(db).then(removed => {
    const total = Object.values(removed).reduce((sum, n) => sum + n, 0);
    if (total) console.log(`[cleanup] Removed ${total} expired session(s) and email link(s).`);
  }).catch(error => console.error('Expired session cleanup failed:', error.code || 'database error'));
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref?.(); // don't keep the process alive just for cleanup
  return timer;
}

module.exports = { deleteExpired, startSessionCleanup };
