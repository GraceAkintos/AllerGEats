const { randomBytes, scrypt, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const express = require('express');
const { listAllergens } = require('./allergens');
const { ensureAccountSchema } = require('./account-schema');
const { resetEmail, verificationEmail } = require('./emails');
const derive = promisify(scrypt);
const COOKIE = 'allerg_session';
const TTL = 7 * 24 * 60 * 60 * 1000;
const RESET_TTL = 30 * 60 * 1000;
const VERIFY_TTL = 24 * 60 * 60 * 1000;
const TOKEN_RE = /^[a-f0-9]{64}$/;
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
// Session and email-link tokens are stored hashed, so a leaked table can't be used to sign in.
const digest = token => createHash('sha256').update(token).digest('hex');
async function publicUser(row) {
  const { readPreferences } = await import('../shared/preferences.mjs');
  return {
    id: row.user_id, name: row.name, email: row.email, role: row.user_role === 1 ? 'admin' : 'user',
    // Only an explicit NULL means unverified, so accounts keep working if the column isn't set up yet.
    emailVerified: row.email_verified_at !== null,
    preferences: readPreferences(row.preferences),
  };
}
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64, options);
  return `${salt}:${key.toString('hex')}`;
}
async function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) return false;
  const [salt, hex] = stored.split(':');
  const key = await derive(password, salt, 64, options);
  const expected = Buffer.from(hex, 'hex');
  return expected.length === key.length && timingSafeEqual(expected, key);
}
function sessionToken(req) {
  const value = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  return TOKEN_RE.test(value || '') ? value : null;
}
// The logged-in user for this request, or null (for routes that work either way).
async function sessionUser(db, req) {
  const token = sessionToken(req);
  if (!token) return null;
  const [rows] = await db.execute('SELECT u.* FROM users u JOIN auth_sessions s ON s.user_id = u.user_id WHERE s.token_hash = ? AND s.expires_at > ?', [digest(token), new Date()]);
  return rows[0] ?? null;
}
function createRequireSession(db) {
  async function requireSession(req, res, next) {
    const user = await sessionUser(db, req);
    if (user) {
      req.user = user;
      return next();
    }
    res.status(401).json({ message: 'Please log in.' });
  }
  return requireSession;
}
// `mailer` can be replaced in tests so no real email is sent.
function createAuthRouter(db, { origin = 'http://localhost:3000', production = false, mailer = require('./mailer') } = {}) {
  const router = express.Router();
  const requireSession = createRequireSession(db);
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: production, path: '/' };
  // Single-process throttle. Use a shared limiter before running multiple API instances.
  const attempts = new Map();
  const dummyHash = hashPassword(randomBytes(32).toString('hex'));
  const accountSetup = ensureAccountSchema(db).then(() => true).catch(error => {
    console.error('Account storage setup failed:', error.code || 'database error');
    return false;
  });
  const unavailable = { message: 'This feature is not available right now. Please try again later.' };
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site')) {
      return res.status(403).json({ message: 'Request origin is not allowed.' });
    }
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ message: 'Send JSON data.' });
    next();
  });
  const throttled = ['/login', '/register', '/profile', '/password', '/forgot-password', '/reset-password',
    '/verify-email', '/resend-verification', '/delete-account'];
  router.use(throttled, (req, res, next) => {
    if (req.method !== 'POST') return next();
    const now = Date.now();
    for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
    const entry = attempts.get(req.ip) || { count: 0, until: now + 15 * 60 * 1000 };
    attempts.set(req.ip, entry);
    if (++entry.count > 20) {
      res.set('Retry-After', String(Math.ceil((entry.until - now) / 1000)));
      return res.status(429).json({ message: 'Too many attempts. Please try again in 15 minutes.' });
    }
    next();
  });
  async function issueSession(req, userId, connection = db) {
    const token = randomBytes(32).toString('hex');
    await connection.execute('INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [digest(token), userId, new Date(Date.now() + TTL)]);
    const previous = sessionToken(req);
    if (previous) await connection.execute('DELETE FROM auth_sessions WHERE token_hash = ?', [digest(previous)]);
    return token;
  }
  // Emails a fresh verification link (older ones stop working). The email is sent in the background;
  // returns false when email isn't set up.
  async function sendVerification(userId, name, email) {
    if (!mailer.mailConfigured() || !await accountSetup) return false;
    const token = randomBytes(32).toString('hex');
    await db.execute('DELETE FROM email_verification_tokens WHERE user_id = ?', [userId]);
    await db.execute('INSERT INTO email_verification_tokens (token_hash, user_id, email, expires_at) VALUES (?, ?, ?, ?)',
      [digest(token), userId, email, new Date(Date.now() + VERIFY_TTL)]);
    mailer.sendMail({ to: email, ...verificationEmail(name, `${origin}/verify-email?token=${token}`) }).catch(error => {
      console.error('Verification email failed:', error.code || error.responseCode || 'mail error');
    });
    return true;
  }
  router.post('/register', async (req, res) => {
    const fields = ['firstName', 'lastName', 'email', 'password', 'confirmPassword'];
    if (!req.body || fields.some(key => typeof req.body[key] !== 'string')) return res.status(400).json({ message: 'Complete all account fields.' });
    const { validateRegisterForm } = await import('../shared/auth-validation.mjs');
    const errors = validateRegisterForm(req.body);
    if (Object.keys(errors).length) return res.status(400).json({ message: Object.values(errors)[0], errors });
    const { firstName, lastName, password } = req.body;
    const email = req.body.email.trim().toLowerCase();
    const name = `${firstName.trim()} ${lastName.trim()}`;
    const passwordHash = await hashPassword(password);
    let result;
    let token;
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      [result] = await connection.execute('INSERT INTO users (name, email, preferences, password_hash) VALUES (?, ?, ?, ?)', [name, email, '', passwordHash]);
      token = await issueSession(req, result.insertId, connection);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'An account with this email already exists. Please log in.' });
      throw error;
    } finally { connection.release(); }
    // The account works either way; a failed email can be resent from the profile page.
    await sendVerification(result.insertId, name, email).catch(error => {
      console.error('Verification email setup failed:', error.code || 'database error');
    });
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: TTL });
    res.status(201).json({ user: { id: result.insertId, name, email, role: 'user', emailVerified: false, preferences: null } });
  });
  router.post('/login', async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || email.trim().length > 150 || !password.length || password.length > 64) return res.status(400).json({ message: 'Enter a valid email and password.' });
    const [rows] = await db.execute('SELECT * FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    const user = rows[0];
    const valid = await verifyPassword(password, user?.password_hash || await dummyHash);
    if (!user || !valid) return res.status(401).json({ message: 'Incorrect email or password.' });
    const connection = await db.getConnection();
    let token;
    try {
      await connection.beginTransaction();
      // A password change may have completed while login was verifying the old hash.
      const [current] = await connection.execute('SELECT password_hash FROM users WHERE user_id = ? FOR UPDATE', [user.user_id]);
      if (current[0]?.password_hash !== user.password_hash) {
        await connection.rollback();
        return res.status(401).json({ message: 'Account changed. Please log in again.' });
      }
      token = await issueSession(req, user.user_id, connection);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: TTL });
    res.json({ user: await publicUser(user) });
  });
  router.get('/me', requireSession, async (req, res) => {
    res.json({ user: await publicUser(req.user) });
  });
  router.post('/profile', requireSession, async (req, res) => {
    const { firstName, lastName, email, currentPassword } = req.body || {};
    if ([firstName, lastName, email, currentPassword].some(value => typeof value !== 'string')) {
      return res.status(400).json({ message: 'Complete all account fields and enter your current password.' });
    }
    const { validateName, validateEmail } = await import('../shared/auth-validation.mjs');
    const error = validateName(firstName, 'First name') || validateName(lastName, 'Last name') || validateEmail(email);
    if (error) return res.status(400).json({ message: error });
    if (currentPassword.length > 64 || !await verifyPassword(currentPassword, req.user.password_hash)) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    const name = `${firstName.trim()} ${lastName.trim()}`;
    const normalizedEmail = email.trim().toLowerCase();
    // A new address has to be verified again, and reset links sent to the old one stop working.
    const emailChanged = normalizedEmail !== req.user.email && await accountSetup;
    try {
      if (emailChanged) {
        await db.execute('UPDATE users SET name = ?, email = ?, email_verified_at = NULL WHERE user_id = ?', [name, normalizedEmail, req.user.user_id]);
        await db.execute('DELETE FROM password_reset_tokens WHERE user_id = ?', [req.user.user_id]);
      } else {
        await db.execute('UPDATE users SET name = ?, email = ? WHERE user_id = ?', [name, normalizedEmail, req.user.user_id]);
      }
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'An account with this email already exists.' });
      throw error;
    }
    const updated = { ...req.user, name, email: normalizedEmail, ...(emailChanged ? { email_verified_at: null } : {}) };
    if (emailChanged) {
      await sendVerification(req.user.user_id, name, normalizedEmail).catch(error => {
        console.error('Verification email setup failed:', error.code || 'database error');
      });
    }
    res.json({ user: await publicUser(updated) });
  });
  router.post('/password', requireSession, async (req, res) => {
    const { currentPassword, newPassword, confirmNewPassword } = req.body || {};
    if ([currentPassword, newPassword, confirmNewPassword].some(value => typeof value !== 'string')) {
      return res.status(400).json({ message: 'Complete all password fields.' });
    }
    const { validatePassword, validateConfirmPassword } = await import('../shared/auth-validation.mjs');
    const error = validatePassword(newPassword) || validateConfirmPassword(newPassword, confirmNewPassword);
    if (error) return res.status(400).json({ message: error });
    if (currentPassword.length > 64 || !await verifyPassword(currentPassword, req.user.password_hash)) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    const passwordHash = await hashPassword(newPassword);
    const connection = await db.getConnection();
    let token;
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute('UPDATE users SET password_hash = ? WHERE user_id = ? AND password_hash = ?', [passwordHash, req.user.user_id, req.user.password_hash]);
      if (!result.affectedRows) {
        await connection.rollback();
        return res.status(409).json({ message: 'Your account changed. Please log in again.' });
      }
      await connection.execute('DELETE FROM auth_sessions WHERE user_id = ?', [req.user.user_id]);
      token = await issueSession(req, req.user.user_id, connection);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: TTL });
    res.json({ user: await publicUser(req.user) });
  });
  router.post('/preferences', requireSession, async (req, res) => {
    const { validatePreferences, serializePreferences } = await import('../shared/preferences.mjs');
    // Allergies must be ones in the allergens table.
    const allergenIds = (await listAllergens(db)).map(allergen => allergen.id);
    const errors = validatePreferences(req.body, allergenIds);
    if (Object.keys(errors).length) return res.status(400).json({ message: Object.values(errors)[0], errors });
    let preferences;
    try { preferences = serializePreferences(req.body); }
    catch (error) { return res.status(400).json({ message: error.message }); }
    // Ownership always comes from the session, never a user ID supplied by the browser.
    await db.execute('UPDATE users SET preferences = ? WHERE user_id = ?', [preferences, req.user.user_id]);
    res.json({ user: await publicUser({ ...req.user, preferences }) });
  });
  // Always answers the same way whether or not the email has an account, so this can't be used
  // to find out who is registered. The email is sent in the background for the same reason.
  router.post('/forgot-password', async (req, res) => {
    const { email } = req.body || {};
    const { validateEmail } = await import('../shared/auth-validation.mjs');
    if (typeof email !== 'string' || validateEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
    if (!mailer.mailConfigured() || !await accountSetup) {
      return res.status(503).json({ message: 'Password reset is not available right now. Please try again later.' });
    }
    const [rows] = await db.execute('SELECT user_id, name, email FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    const user = rows[0];
    if (user) {
      const token = randomBytes(32).toString('hex');
      // Only the newest link works; requesting another one cancels the old ones.
      await db.execute('DELETE FROM password_reset_tokens WHERE user_id = ?', [user.user_id]);
      await db.execute('INSERT INTO password_reset_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
        [digest(token), user.user_id, new Date(Date.now() + RESET_TTL)]);
      mailer.sendMail({ to: user.email, ...resetEmail(user.name, `${origin}/reset-password?token=${token}`) }).catch(error => {
        console.error('Password reset email failed:', error.code || error.responseCode || 'mail error');
      });
    }
    res.json({ message: 'If an account exists for that email, a reset link is on its way. It expires in 30 minutes.' });
  });
  router.post('/reset-password', async (req, res) => {
    const { token, newPassword, confirmNewPassword } = req.body || {};
    if ([token, newPassword, confirmNewPassword].some(value => typeof value !== 'string')) {
      return res.status(400).json({ message: 'Complete all password fields.' });
    }
    const invalidLink = { message: 'This reset link is invalid or has expired. Please request a new one.' };
    if (!TOKEN_RE.test(token)) return res.status(400).json(invalidLink);
    const { validatePassword, validateConfirmPassword } = await import('../shared/auth-validation.mjs');
    const error = validatePassword(newPassword) || validateConfirmPassword(newPassword, confirmNewPassword);
    if (error) return res.status(400).json({ message: error });
    if (!await accountSetup) return res.status(503).json(unavailable);
    const passwordHash = await hashPassword(newPassword);
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        'SELECT user_id FROM password_reset_tokens WHERE token_hash = ? AND expires_at > ? FOR UPDATE', [digest(token), new Date()]);
      if (!rows[0]) {
        await connection.rollback();
        return res.status(400).json(invalidLink);
      }
      const userId = rows[0].user_id;
      // Opening the emailed link also proves the user owns the address.
      await connection.execute('UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE user_id = ?',
        [passwordHash, new Date(), userId]);
      // The link is single-use, and every existing login is signed out.
      await connection.execute('DELETE FROM password_reset_tokens WHERE user_id = ?', [userId]);
      await connection.execute('DELETE FROM auth_sessions WHERE user_id = ?', [userId]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
    res.clearCookie(COOKIE, cookieOptions);
    res.json({ message: 'Password updated. Please log in with your new password.' });
  });
  // Works without being logged in, so the link can be opened on any device.
  router.post('/verify-email', async (req, res) => {
    const { token } = req.body || {};
    const invalidLink = { message: 'This verification link is invalid or has expired. Log in and request a new one from your profile.' };
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return res.status(400).json(invalidLink);
    if (!await accountSetup) return res.status(503).json(unavailable);
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      // The link only counts for the address it was sent to, in case the email changed since.
      const [rows] = await connection.execute(`SELECT t.user_id FROM email_verification_tokens t
        JOIN users u ON u.user_id = t.user_id AND u.email = t.email
        WHERE t.token_hash = ? AND t.expires_at > ? FOR UPDATE`, [digest(token), new Date()]);
      if (!rows[0]) {
        await connection.rollback();
        return res.status(400).json(invalidLink);
      }
      await connection.execute('UPDATE users SET email_verified_at = ? WHERE user_id = ?', [new Date(), rows[0].user_id]);
      await connection.execute('DELETE FROM email_verification_tokens WHERE user_id = ?', [rows[0].user_id]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
    res.json({ message: 'Your email address is verified. Thank you!' });
  });
  router.post('/resend-verification', requireSession, async (req, res) => {
    if (req.user.email_verified_at !== null) return res.status(400).json({ message: 'Your email address is already verified.' });
    if (!await sendVerification(req.user.user_id, req.user.name, req.user.email)) {
      return res.status(503).json({ message: 'Verification emails are not available right now. Please try again later.' });
    }
    res.json({ message: `We sent a new verification link to ${req.user.email}. It expires in 24 hours.` });
  });
  // Deletes the account and everything tied to it. Sessions, reviews, favorites and email links are
  // removed by the database's ON DELETE CASCADE rules. Reset tokens are deleted explicitly too, for
  // databases created before their foreign key was added (see db/migrations/2026-11-28-cleanup.sql).
  router.post('/delete-account', requireSession, async (req, res) => {
    const { currentPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 64 ||
        !await verifyPassword(currentPassword, req.user.password_hash)) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    if (!await accountSetup) return res.status(503).json(unavailable);
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      if (req.user.user_role === 1) {
        const [admins] = await connection.execute('SELECT user_id FROM users WHERE user_role = 1 FOR UPDATE');
        if (admins.length <= 1) {
          await connection.rollback();
          return res.status(409).json({ message: 'You are the only administrator. Make another account an administrator before deleting this one.' });
        }
      }
      await connection.execute('DELETE FROM password_reset_tokens WHERE user_id = ?', [req.user.user_id]);
      await connection.execute('DELETE FROM users WHERE user_id = ?', [req.user.user_id]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
    res.clearCookie(COOKIE, cookieOptions);
    res.json({ message: 'Your account and its data have been deleted.' });
  });
  router.post('/logout', async (req, res) => {
    const token = sessionToken(req);
    if (token) await db.execute('DELETE FROM auth_sessions WHERE token_hash = ?', [digest(token)]);
    res.clearCookie(COOKIE, cookieOptions);
    res.status(204).end();
  });
  return router;
}
module.exports = { createRequireSession, createAuthRouter, hashPassword, verifyPassword, publicUser, sessionUser };
