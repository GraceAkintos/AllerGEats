const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createAuthRouter, hashPassword, verifyPassword } = require('../auth');
const { createFakeDb, createFakeMailer, startApp, SESSION_COOKIE } = require('./helpers');

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct#Pass1';
const NEW_PASSWORD = 'Brand-New#Pass2';
const digest = token => createHash('sha256').update(token).digest('hex');
let passwordHash;

test.before(async () => { passwordHash = await hashPassword(PASSWORD); });

const userRow = (overrides = {}) => ({
  user_id: 7, name: 'Ada Lovelace', email: 'ada@example.com', preferences: '', user_role: 0,
  password_hash: passwordHash, email_verified_at: new Date('2026-01-01'), ...overrides,
});

// Runs the auth router against a fake database. `user` is the logged-in account (or null).
async function setup({ user = userRow(), handlers = [], mailer = createFakeMailer() } = {}) {
  const db = createFakeDb([
    [/JOIN auth_sessions/, () => [user ? [user] : []]],
    ...handlers,
  ]);
  const app = await startApp(a => a.use('/api/auth', createAuthRouter(db, { origin: ORIGIN, mailer })));
  return { db, mailer, ...app };
}

test('passwords are hashed with a random salt and verified', async () => {
  const again = await hashPassword(PASSWORD);
  assert.notEqual(again, passwordHash, 'two hashes of the same password differ');
  assert.equal(await verifyPassword(PASSWORD, passwordHash), true);
  assert.equal(await verifyPassword('Wrong#Pass1', passwordHash), false);
  assert.equal(await verifyPassword(PASSWORD, 'not-a-hash'), false);
});

test('requests from another site are rejected', async (t) => {
  const app = await setup();
  t.after(app.close);
  const res = await app.request('POST', '/api/auth/login', { email: 'a@b.co', password: 'x' }, { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
});

test('/me reports whether the email is verified', async (t) => {
  for (const [verifiedAt, expected] of [[new Date(), true], [null, false]]) {
    const app = await setup({ user: userRow({ email_verified_at: verifiedAt }) });
    const res = await app.request('GET', '/api/auth/me', undefined, { cookie: SESSION_COOKIE });
    await app.close();
    assert.equal(res.status, 200);
    assert.equal(res.body.user.emailVerified, expected);
    assert.equal(res.body.user.password_hash, undefined, 'never exposes the password hash');
  }
});

test.describe('register', () => {
  test('creates an unverified account and emails a verification link', async (t) => {
    const app = await setup({ user: null });
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/register', {
      firstName: 'Ada', lastName: 'Lovelace', email: 'Ada@Example.com', password: PASSWORD, confirmPassword: PASSWORD,
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.email, 'ada@example.com');
    assert.equal(res.body.user.emailVerified, false);
    assert.match(res.headers.get('set-cookie'), /allerg_session=[a-f0-9]{64}; .*HttpOnly/);
    assert.equal(app.mailer.sent.length, 1);
    assert.equal(app.mailer.sent[0].to, 'ada@example.com');
    assert.match(app.mailer.sent[0].text, /\/verify-email\?token=[a-f0-9]{64}/);
  });

  test('rejects a weak password', async (t) => {
    const app = await setup({ user: null });
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/register', {
      firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', password: 'password', confirmPassword: 'password',
    });
    assert.equal(res.status, 400);
    assert.equal(app.db.ran(/INSERT INTO users/), false);
  });
});

test.describe('forgot password', () => {
  test('gives the same answer for known and unknown emails, but only emails real accounts', async (t) => {
    const app = await setup({
      handlers: [[/SELECT user_id, name, email FROM users/, params => [params[0] === 'ada@example.com' ? [userRow()] : []]]],
    });
    t.after(app.close);
    const unknown = await app.request('POST', '/api/auth/forgot-password', { email: 'nobody@example.com' });
    assert.equal(app.mailer.sent.length, 0);
    const known = await app.request('POST', '/api/auth/forgot-password', { email: 'ADA@example.com' });
    assert.equal(unknown.status, 200);
    assert.deepEqual(known.body, unknown.body);
    assert.equal(app.mailer.sent.length, 1);

    const token = app.mailer.sent[0].text.match(/reset-password\?token=([a-f0-9]{64})/)[1];
    const insert = app.db.find(/INSERT INTO password_reset_tokens/);
    assert.equal(insert.params[0], digest(token), 'only the hash of the token is stored');
    assert.ok(insert.params[2] - Date.now() <= 30 * 60 * 1000, 'link expires within 30 minutes');
  });

  test('is unavailable when email is not configured', async (t) => {
    const app = await setup({ mailer: createFakeMailer({ configured: false }) });
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/forgot-password', { email: 'ada@example.com' });
    assert.equal(res.status, 503);
  });
});

test.describe('reset password', () => {
  const token = 'b'.repeat(64);
  const body = { token, newPassword: NEW_PASSWORD, confirmNewPassword: NEW_PASSWORD };

  test('rejects a malformed or unknown link', async (t) => {
    const app = await setup();
    t.after(app.close);
    assert.equal((await app.request('POST', '/api/auth/reset-password', { ...body, token: 'short' })).status, 400);
    const res = await app.request('POST', '/api/auth/reset-password', body);
    assert.equal(res.status, 400);
    assert.match(res.body.message, /invalid or has expired/);
    assert.equal(app.db.ran(/UPDATE users SET password_hash/), false);
  });

  test('sets the new password, uses up the link and signs out every session', async (t) => {
    const app = await setup({ handlers: [[/FROM password_reset_tokens WHERE token_hash/, [[{ user_id: 7 }]]]] });
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/reset-password', body);
    assert.equal(res.status, 200);
    const update = app.db.find(/UPDATE users SET password_hash/);
    assert.equal(await verifyPassword(NEW_PASSWORD, update.params[0]), true);
    assert.ok(app.db.ran(/DELETE FROM password_reset_tokens WHERE user_id/));
    assert.ok(app.db.ran(/DELETE FROM auth_sessions WHERE user_id/));
    assert.ok(app.db.ran(/^COMMIT$/));
  });
});

test.describe('email verification', () => {
  test('a valid link marks the email verified', async (t) => {
    const app = await setup({ handlers: [[/FROM email_verification_tokens t/, [[{ user_id: 7 }]]]] });
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/verify-email', { token: 'c'.repeat(64) });
    assert.equal(res.status, 200);
    assert.ok(app.db.ran(/UPDATE users SET email_verified_at = \?/));
    assert.ok(app.db.ran(/DELETE FROM email_verification_tokens WHERE user_id/));
  });

  test('an unknown or expired link is rejected', async (t) => {
    const app = await setup();
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/verify-email', { token: 'c'.repeat(64) });
    assert.equal(res.status, 400);
    assert.equal(app.db.ran(/UPDATE users SET email_verified_at/), false);
  });

  test('resending only works for unverified accounts', async (t) => {
    const verified = await setup();
    const res = await verified.request('POST', '/api/auth/resend-verification', {}, { cookie: SESSION_COOKIE });
    await verified.close();
    assert.equal(res.status, 400);

    const app = await setup({ user: userRow({ email_verified_at: null }) });
    t.after(app.close);
    const resent = await app.request('POST', '/api/auth/resend-verification', {}, { cookie: SESSION_COOKIE });
    assert.equal(resent.status, 200);
    assert.equal(app.mailer.sent.length, 1);
    assert.ok(app.db.ran(/DELETE FROM email_verification_tokens WHERE user_id/), 'older links stop working');
  });

  test('changing your email requires verifying the new address', async (t) => {
    const app = await setup();
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/profile',
      { firstName: 'Ada', lastName: 'Lovelace', email: 'new@example.com', currentPassword: PASSWORD }, { cookie: SESSION_COOKIE });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.emailVerified, false);
    assert.ok(app.db.ran(/email_verified_at = NULL/));
    assert.equal(app.mailer.sent[0].to, 'new@example.com');
  });
});

test.describe('delete account', () => {
  test('requires the correct password', async (t) => {
    const app = await setup();
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/delete-account', { currentPassword: 'Wrong#Pass1' }, { cookie: SESSION_COOKIE });
    assert.equal(res.status, 400);
    assert.equal(app.db.ran(/DELETE FROM users/), false);
  });

  test('requires being logged in', async (t) => {
    const app = await setup({ user: null });
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/delete-account', { currentPassword: PASSWORD });
    assert.equal(res.status, 401);
  });

  test('deletes the account and signs the browser out', async (t) => {
    const app = await setup();
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/delete-account', { currentPassword: PASSWORD }, { cookie: SESSION_COOKIE });
    assert.equal(res.status, 200);
    assert.deepEqual(app.db.find(/DELETE FROM users/).params, [7]);
    assert.ok(app.db.ran(/DELETE FROM password_reset_tokens WHERE user_id/));
    assert.match(res.headers.get('set-cookie'), /allerg_session=;/);
  });

  test('the last administrator cannot delete their account', async (t) => {
    const app = await setup({
      user: userRow({ user_role: 1 }),
      handlers: [[/WHERE user_role = 1/, [[{ user_id: 7 }]]]],
    });
    t.after(app.close);
    const res = await app.request('POST', '/api/auth/delete-account', { currentPassword: PASSWORD }, { cookie: SESSION_COOKIE });
    assert.equal(res.status, 409);
    assert.equal(app.db.ran(/DELETE FROM users/), false);
  });
});
