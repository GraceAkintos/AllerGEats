const test = require('node:test');
const assert = require('node:assert/strict');
const { deleteExpired } = require('../session-cleanup');
const { createFakeDb } = require('./helpers');

test('removes expired sessions and email links', async () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const db = createFakeDb([[/DELETE FROM auth_sessions/, [{ affectedRows: 3 }]]]);
  const removed = await deleteExpired(db, now);
  assert.deepEqual(removed, { auth_sessions: 3, password_reset_tokens: 1, email_verification_tokens: 1 });
  for (const call of db.calls) {
    assert.match(call.sql, /WHERE expires_at <= \?$/);
    assert.deepEqual(call.params, [now]);
  }
});

test('skips tables that have not been created yet', async () => {
  const missing = Object.assign(new Error('missing'), { code: 'ER_NO_SUCH_TABLE' });
  const db = createFakeDb([[/email_verification_tokens/, () => { throw missing; }]]);
  const removed = await deleteExpired(db);
  assert.equal(removed.email_verification_tokens, 0);
});

test('other database errors are reported', async () => {
  const db = createFakeDb([[/auth_sessions/, () => { throw Object.assign(new Error('down'), { code: 'ECONNREFUSED' }); }]]);
  await assert.rejects(deleteExpired(db), /down/);
});
