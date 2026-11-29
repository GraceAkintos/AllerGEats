// Runs a .sql file against the database in server/.env, one statement at a time, printing each.
// Usage (from server/): node scripts/runSql.js db/migrations/<file>.sql
// Statements are split on semicolons at the end of a line, so keep one statement per `;`-terminated block.
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const db = require('../db');

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/runSql.js <file.sql>');
  process.exit(1);
}

const statements = fs.readFileSync(file, 'utf8')
  .split('\n').filter((line) => !line.trim().startsWith('--')).join('\n')
  .split(/;\s*$/m).map((s) => s.trim()).filter(Boolean);

(async () => {
  for (const [i, sql] of statements.entries()) {
    const [result] = await db.query(sql);
    const summary = result.affectedRows !== undefined ? ` (${result.affectedRows} rows affected)` : '';
    console.log(`[${i + 1}/${statements.length}] ok${summary}: ${sql.split('\n')[0]}`);
  }
  process.exit(0);
})().catch((error) => {
  console.error(`Failed: ${error.code || ''} ${error.message}`);
  console.error('Statements before this one were already applied (MySQL commits schema changes immediately).');
  process.exit(1);
});
