const { randomBytes, scrypt, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const express = require('express');
const { listAllergens } = require('./allergens');
const derive = promisify(scrypt);
const COOKIE = 'allerg_session';
const TTL = 7 * 24 * 60 * 60 * 1000;
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const digest = token => createHash('sha256').update(token).digest('hex');
async function publicUser(row) {
  const { readPreferences } = await import('../shared/preferences.mjs');
  return { id: row.user_id, name: row.name, email: row.email, role: row.user_role === 1 ? 'admin' : 'user', preferences: readPreferences(row.preferences) };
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
  return /^[a-f0-9]{64}$/.test(value || '') ? value : null;
}
function createRequireSession(db) {
  async function requireSession(req, res, next) {
    const token = sessionToken(req);
    if (token) {
      const [rows] = await db.execute('SELECT u.* FROM users u JOIN auth_sessions s ON s.user_id = u.user_id WHERE s.token_hash = ? AND s.expires_at > ?', [digest(token), new Date()]);
      if (rows[0]) {
        req.user = rows[0];
        return next();
      }
    }
    res.status(401).json({ message: 'Please log in.' });
  }
  return requireSession;
}
function createAuthRouter(db, { origin = 'http://localhost:3000', production = false } = {}) {
  const router = express.Router();
  const requireSession = createRequireSession(db);
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: production, path: '/' };
  // Single-process throttle. Use a shared limiter before running multiple API instances.
  const attempts = new Map();
  const dummyHash = hashPassword(randomBytes(32).toString('hex'));
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site')) {
      return res.status(403).json({ message: 'Request origin is not allowed.' });
    }
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ message: 'Send JSON data.' });
    next();
  });
  router.use(['/login', '/register', '/profile', '/password'], (req, res, next) => {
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
  router.post('/register', async (req, res) => {
    const fields = ['firstName', 'lastName', 'email', 'password', 'confirmPassword'];
    if (!req.body || fields.some(key => typeof req.body[key] !== 'string')) return res.status(400).json({ message: 'Complete all account fields.' });
    const { validateRegisterForm } = await import('../shared/auth-validation.mjs');
    const errors = validateRegisterForm(req.body);
    if (Object.keys(errors).length) return res.status(400).json({ message: Object.values(errors)[0], errors });
    const { firstName, lastName, password } = req.body;
    const email = req.body.email.trim().toLowerCase();
    const passwordHash = await hashPassword(password);
    let result;
    let token;
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      [result] = await connection.execute('INSERT INTO users (name, email, preferences, password_hash) VALUES (?, ?, ?, ?)', [`${firstName.trim()} ${lastName.trim()}`, email, '', passwordHash]);
      token = await issueSession(req, result.insertId, connection);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'An account with this email already exists. Please log in.' });
      throw error;
    } finally { connection.release(); }
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: TTL });
    res.status(201).json({ user: { id: result.insertId, name: `${firstName.trim()} ${lastName.trim()}`, email, preferences: null } });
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
    try {
      await db.execute('UPDATE users SET name = ?, email = ? WHERE user_id = ?', [name, normalizedEmail, req.user.user_id]);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'An account with this email already exists.' });
      throw error;
    }
    res.json({ user: await publicUser({ ...req.user, name, email: normalizedEmail }) });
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
  router.post('/logout', async (req, res) => {
    const token = sessionToken(req);
    if (token) await db.execute('DELETE FROM auth_sessions WHERE token_hash = ?', [digest(token)]);
    res.clearCookie(COOKIE, cookieOptions);
    res.status(204).end();
  });
  return router;
}
module.exports = { createRequireSession, createAuthRouter, hashPassword, verifyPassword };
