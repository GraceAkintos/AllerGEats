// Test helpers: a stand-in database that records every query, and a way to run a router on a
// real local HTTP server. Nothing here touches the real MySQL database or sends real email.
const { once } = require('node:events');
const express = require('express');

// handlers: [[/regex matching the SQL/, result or (params, sql) => result], ...]. The first match wins.
// Unmatched SELECTs return no rows; other statements report one affected row.
function createFakeDb(handlers = []) {
  const calls = [];
  const all = [
    ...handlers,
    // Account setup: pretend the email_verified_at column already exists.
    [/information_schema\.COLUMNS/, [[{ COLUMN_NAME: 'email_verified_at' }]]],
  ];
  async function run(sql, params = []) {
    calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
    for (const [pattern, result] of all) {
      if (pattern.test(sql)) return typeof result === 'function' ? result(params, sql) : result;
    }
    return /^\s*SELECT/i.test(sql) ? [[]] : [{ affectedRows: 1, insertId: 1 }];
  }
  const connection = {
    execute: run, query: run, release() {},
    async beginTransaction() { calls.push({ sql: 'BEGIN', params: [] }); },
    async commit() { calls.push({ sql: 'COMMIT', params: [] }); },
    async rollback() { calls.push({ sql: 'ROLLBACK', params: [] }); },
  };
  return {
    execute: run, query: run, calls,
    async getConnection() { return connection; },
    ran: pattern => calls.some(call => pattern.test(call.sql)),
    find: pattern => calls.find(call => pattern.test(call.sql)),
  };
}

// Records emails instead of sending them.
function createFakeMailer({ configured = true } = {}) {
  const sent = [];
  return { sent, mailConfigured: () => configured, sendMail: async message => { sent.push(message); } };
}

// Mounts routers on a fresh app listening on a random local port.
async function startApp(mount) {
  const app = express();
  app.use(express.json({ limit: '16kb' }));
  mount(app);
  app.use((error, req, res, next) => res.status(500).json({ message: error.message }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(method, path, body, { cookie, origin } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    if (origin) headers.Origin = origin;
    const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  }
  return { request, close: () => new Promise(resolve => server.close(resolve)) };
}

const SESSION_TOKEN = 'a'.repeat(64);
const SESSION_COOKIE = `allerg_session=${SESSION_TOKEN}`;

module.exports = { createFakeDb, createFakeMailer, startApp, SESSION_TOKEN, SESSION_COOKIE };
