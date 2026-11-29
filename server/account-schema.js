// Tables and columns for account features. The project has no migration tool, so these are created
// when the server starts (like the menu tables). Every step is safe to run again.

async function ensureAccountSchema(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS password_reset_tokens (
    token_hash CHAR(64) PRIMARY KEY, user_id INT NOT NULL, expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (user_id),
    CONSTRAINT fk_reset_token_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE)`);
  await db.query(`CREATE TABLE IF NOT EXISTS email_verification_tokens (
    token_hash CHAR(64) PRIMARY KEY, user_id INT NOT NULL, email VARCHAR(150) NOT NULL, expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (user_id), INDEX (expires_at),
    FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE)`);
  const [columns] = await db.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'email_verified_at'`);
  if (!columns.length) {
    try {
      await db.query('ALTER TABLE users ADD COLUMN email_verified_at DATETIME NULL');
    } catch (error) {
      if (error.code === 'ER_DUP_FIELDNAME') return; // another server instance added it first
      throw error;
    }
    // Accounts created before email verification existed are treated as verified.
    await db.query('UPDATE users SET email_verified_at = COALESCE(created_at, CURRENT_TIMESTAMP)');
  }
}

async function ensureFavoritesTable(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS user_favorites (
    user_id INT NOT NULL, google_place_id VARCHAR(255) NOT NULL, snapshot JSON NOT NULL,
    saved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, google_place_id),
    FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE)`);
}

module.exports = { ensureAccountSchema, ensureFavoritesTable };
