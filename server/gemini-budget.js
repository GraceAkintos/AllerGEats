const { randomUUID } = require('node:crypto');
const MINUTE = 60000;
const DAY = 24 * 60 * MINUTE;

function budgetError(code, message, retryAt = null) {
  return Object.assign(new Error(message), { code, retryAt });
}
function readBudget(env = process.env) {
  const values = ['GEMINI_BUDGET_RPM', 'GEMINI_BUDGET_TPM', 'GEMINI_BUDGET_RPD'].map((key) => Number(env[key]));
  if (!values.every((value) => Number.isSafeInteger(value) && value > 0)) {
    throw budgetError('GEMINI_BUDGET_CONFIG_REQUIRED', 'Gemini calls are paused. Set GEMINI_BUDGET_RPM, GEMINI_BUDGET_TPM and GEMINI_BUDGET_RPD below your project limits first.');
  }
  return { rpm: values[0], tpm: values[1], rpd: values[2] };
}

// Persistent shared row: API workers, CLI commands and server restarts all use the same budget.
// Only timestamps and token reservations are stored, never prompts, responses or API keys.
function mysqlBudgetStore(db) {
  let ready;
  async function ensure() {
    if (!ready) {
      ready = (async () => {
        await db.query(`CREATE TABLE IF NOT EXISTS gemini_api_budget (
          budget_key VARCHAR(32) PRIMARY KEY, state_json JSON NOT NULL)`);
        await db.query("INSERT IGNORE INTO gemini_api_budget (budget_key, state_json) VALUES ('shared-project', ?)",
          [JSON.stringify({ events: [], blockedUntil: 0 })]);
      })().catch((error) => { ready = null; throw error; });
    }
    await ready;
  }
  return { transact: async (change) => {
    await ensure();
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [[row]] = await connection.query("SELECT state_json, UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000 AS now_ms FROM gemini_api_budget WHERE budget_key = 'shared-project' FOR UPDATE");
      const state = typeof row.state_json === 'string' ? JSON.parse(row.state_json) : row.state_json;
      const result = change(state, Number(row.now_ms));
      await connection.query("UPDATE gemini_api_budget SET state_json = ? WHERE budget_key = 'shared-project'", [JSON.stringify(state)]);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  } };
}

function createGeminiBudget(store, { config = readBudget } = {}) {
  async function check(tokens = 0, reserve = false) {
    const limits = config(); // Fail closed before touching storage or the API when unconfigured.
    if (!Number.isSafeInteger(tokens) || tokens < 0) throw new Error('Invalid Gemini token reservation.');
    if (tokens > limits.tpm) throw budgetError('GEMINI_REQUEST_TOO_LARGE', 'This request exceeds the configured Gemini input budget; use a smaller menu source or review the token budget.');
    const outcome = await store.transact((state, now) => {
      if (!Array.isArray(state.events) || !Number.isFinite(state.blockedUntil)) throw new Error('Gemini budget storage is invalid; calls are paused.');
      state.events = state.events.filter((event) => event.at > now - DAY);
      let retryAt = state.blockedUntil > now ? state.blockedUntil : 0;
      if (state.events.length >= limits.rpd) retryAt = Math.max(retryAt, state.events[state.events.length - limits.rpd].at + DAY);
      const recent = state.events.filter((event) => event.at > now - MINUTE);
      if (recent.length >= limits.rpm) retryAt = Math.max(retryAt, recent[recent.length - limits.rpm].at + MINUTE);
      let used = recent.reduce((sum, event) => sum + event.tokens, 0);
      for (const event of recent) {
        if (used + tokens <= limits.tpm) break;
        used -= event.tokens;
        retryAt = Math.max(retryAt, event.at + MINUTE);
      }
      if (retryAt > now) return { retryAt };
      if (!reserve) return {};
      const id = randomUUID();
      state.events.push({ id, at: now, tokens });
      return { id };
    });
    if (outcome.retryAt) throw budgetError('GEMINI_BUDGET_PAUSED', `Gemini request budget reached; paused until ${new Date(outcome.retryAt).toISOString()}. Previous saved results were kept.`, outcome.retryAt);
    return outcome.id;
  }
  function pruneFallbacks(state, now) {
    state.fallbacks = Object.fromEntries(Object.entries(state.fallbacks ?? {}).filter(([, entry]) =>
      typeof entry?.model === 'string' && Number.isFinite(entry.expiresAt) && entry.expiresAt > now));
    return state.fallbacks;
  }
  return {
    fallbackFor: async (fingerprint) => {
      config();
      return store.transact((state, now) => pruneFallbacks(state, now)[fingerprint]?.model ?? null);
    },
    rememberFallback: (fingerprint, model) => store.transact((state, now) => {
      const fallbacks = pruneFallbacks(state, now);
      fallbacks[fingerprint] = { model, expiresAt: now + DAY + 5 * MINUTE };
      while (Object.keys(fallbacks).length > 512) delete fallbacks[Object.keys(fallbacks)[0]];
    }),
    clearFallback: (fingerprint) => store.transact((state, now) => {
      delete pruneFallbacks(state, now)[fingerprint];
    }),
    check: () => check(1),
    reserve: (tokens) => check(tokens, true),
    recordUsage: (id, tokens) => store.transact((state) => {
      const event = state.events.find((entry) => entry.id === id);
      if (event && Number.isSafeInteger(tokens) && tokens >= 0) event.tokens = Math.max(event.tokens, tokens);
    }),
    // A 429 can mean a daily quota exhausted elsewhere in the same Google project. Do not
    // repeatedly probe the provider. A conservative 24-hour project pause is deliberate.
    pauseAfter429: () => store.transact((state, now) => {
      state.blockedUntil = Math.max(state.blockedUntil, now + DAY);
      return state.blockedUntil;
    }),
  };
}

let sharedBudget;
function getGeminiBudget() {
  sharedBudget ??= createGeminiBudget(mysqlBudgetStore(require('./db')));
  return sharedBudget;
}

module.exports = { createGeminiBudget, mysqlBudgetStore, readBudget, getGeminiBudget };
