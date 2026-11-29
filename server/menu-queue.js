const { generateJson } = require('./gemini');
const { hashMenu } = require('./menu-analysis');
const { getGeminiBudget, readBudget } = require('./gemini-budget');
const firecrawl = require('./crawler/firecrawl');
const { menuForPlace } = require('./menus');
const { listAllergens } = require('./allergens');
const { savePrepared } = require('./menu-preparation');
const { collectRestaurantSources, restaurantWebsite } = require('./menu-discovery');
const { websiteOverride, recordMenuOutcome } = require('./restaurant-website');
const { prepareRestaurantBatch } = require('./menu-batch');
const { createMenuSourceCache, hasUsableMenuSources } = require('./menu-source-cache');

const ACTIVE = new Set(['queued', 'collecting', 'analyzing', 'waiting_for_budget', 'budget_setup_required']);
const DEFERRED = new Set(['GEMINI_BUDGET_PAUSED', 'GEMINI_BUDGET_CONFIG_REQUIRED']);
const RETRY_MS = 15 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const TERMINAL = new Set(['ready', 'unavailable', 'failed', 'budget_input_too_large']);

function logText(value) {
  let text = String(value ?? '');
  for (const key of ['GEMINI_API_KEY', 'FIRECRAWL_API_KEY', 'GOOGLE_MAPS_API_KEY']) {
    if (process.env[key]) text = text.replaceAll(process.env[key], '[redacted]');
  }
  return text.replace(/[\r\n\t\x1b]/g, ' ').slice(0, 600);
}


// Three collectors feed a single Gemini consumer in groups of five. Collection and analysis
// overlap, while all generations still reserve the same persistent request budget.
function createMenuQueue(db, dependencies = {}) {
  const readMenu = dependencies.readMenu ?? ((id) => menuForPlace(db, id));
  const preferences = dependencies.preferences ?? (() => listAllergens(db));
  const collectSources = dependencies.collectSources ?? collectRestaurantSources;
  const processBatch = dependencies.processBatch ?? prepareRestaurantBatch;
  // An admin-set website (restaurant-website.js) wins over the one Google Places lists.
  const websiteFor = dependencies.websiteFor ?? (async (placeId) => (db ? await websiteOverride(db, placeId) : null) ?? restaurantWebsite(placeId));
  const save = dependencies.save ?? ((row, menu, analysis, options) => savePrepared(db, row.restaurant_id, menu, analysis, options));
  const checkBudget = dependencies.checkBudget ?? (() => getGeminiBudget().check());
  const maxInputTokens = dependencies.maxInputTokens ?? (() => readBudget().tpm);
  const generate = dependencies.generate ?? generateJson;
  const scrape = dependencies.scrape ?? firecrawl.scrape;
  const now = dependencies.now ?? Date.now;
  const logError = dependencies.logError ?? ((error, context = '') => console.error(`[menu preparation] ERROR ${logText(context)} — ${logText(error.code ? `${error.code}: ${error.message}` : error.message)}`));
  const logProgress = dependencies.logProgress ?? ((message) => console.info(`[menu preparation] ${logText(message)}`));
  const sourceCache = db ? createMenuSourceCache(db, { now }) : null;
  // Saves each finished result on the restaurant, so admins can find ones that need a website.
  const recordOutcome = dependencies.recordOutcome ?? ((placeId, status, error) => (db ? recordMenuOutcome(db, placeId, status, error) : Promise.resolve()));
  const readSources = dependencies.readSources ?? ((id) => sourceCache?.read(id) ?? Promise.resolve(null));
  const writeSources = dependencies.writeSources ?? ((id, source) => sourceCache?.write(id, source) ?? Promise.resolve());
  const statuses = new Map();
  const waiting = [];
  const checkpoints = new Map();
  let running = null;
  let paused = null;
  let resumeTimer = null;
  let currentGroup = [];

  function status(placeId) {
    const job = statuses.get(placeId);
    if (!job) return null;
    return { status: job.status, completed: job.completed ?? 0, total: job.total ?? 0,
      ...(job.retryAt ? { retryAt: job.retryAt } : {}) };
  }
  function update(id, value) {
    statuses.set(id, { ...statuses.get(id), ...value, updatedAt: now() });
  }
  function finish(id, value, { error, stage = 'analysis', cached = false } = {}) {
    const name = statuses.get(id)?.name ?? id;
    checkpoints.delete(id);
    update(id, { ...value, retryAt: null });
    Promise.resolve().then(() => recordOutcome(id, value.status, error))
      .catch((recordError) => logError(recordError, `${logText(name)} — saving menu status`));
    const finished = currentGroup.filter((key) => TERMINAL.has(statuses.get(key)?.status)).length;
    const context = `[${finished}/${currentGroup.length}] ${logText(name)} (${logText(id)})`;
    if (value.status === 'ready') {
      logProgress(cached ? `CACHE ${context} — saved analysis reused; no Gemini call.`
        : `SUCCESS ${context} — ${value.completed} menu item${value.completed === 1 ? '' : 's'} analyzed and saved.`);
    } else {
      logError(error ?? new Error(value.status === 'unavailable' ? 'No readable menu found.' : 'Restaurant analysis did not pass validation.'), `${context} — ${stage}`);
    }
  }
  async function prepare(group) {
    const { isAnalysisFresh, hasUsableSavedMenu } = await import('../shared/menu-analysis.mjs');
    // Check all cached results first so a budget pause does not hide existing fresh analysis.
    for (const row of group) {
      const id = row.google_place_id;
      try {
        const previous = await readMenu(id);
        if (isAnalysisFresh(previous, now())) finish(id, { status: 'ready', completed: previous.items?.length ?? 0, total: previous.items?.length ?? 0 }, { cached: true });
        else {
          const checkpoint = checkpoints.get(id);
          // A saved menu may change or age out while a request waits for budget.
          if (!checkpoint || (checkpoint.savedOnly && (!hasUsableSavedMenu(previous, now()) || hashMenu(previous) !== hashMenu(checkpoint.previous))) ||
              (checkpoint.sources && !checkpoint.savedOnly && !await hasUsableMenuSources(checkpoint.sources, now()))) {
            checkpoints.set(id, { row, previous });
          }
        }
      } catch (error) { finish(id, { status: 'failed' }, { error, stage: 'database read' }); }
    }
    const pending = () => group.filter((row) => checkpoints.has(row.google_place_id));
    try {
      if (!pending().length) return;
      await checkBudget();
      const rows = pending();
      const ready = [];
      let cursor = 0;
      let collectingDone = false;
      let stopped = null;
      let wake;
      const notify = () => { wake?.(); wake = null; };
      const collect = async () => {
        while (!stopped && cursor < rows.length) {
          const row = rows[cursor++];
          const id = row.google_place_id;
          const checkpoint = checkpoints.get(id);
          try {
            if (!checkpoint.sources) {
              if (hasUsableSavedMenu(checkpoint.previous, now())) {
                checkpoint.savedOnly = true;
                checkpoint.sources = { placeId: id, name: row.name ?? id, menuUrl: checkpoint.previous.menuUrl,
                  savedMenu: checkpoint.previous, pages: [] };
                logProgress(`MENU CACHE ${logText(row.name ?? id)} — ${checkpoint.previous.items.length} saved menu items reused; Firecrawl skipped; Gemini analysis needed.`);
              } else {
                const cached = await readSources(row.restaurant_id);
                if (cached) {
                  checkpoint.sources = { ...cached, placeId: id, name: row.name ?? id };
                  logProgress(`SOURCE CACHE ${logText(row.name ?? id)} — saved source pages reused; Firecrawl skipped; Gemini analysis needed.`);
                } else {
                  await checkBudget();
                  if (stopped) break;
                  update(id, { status: 'collecting', retryAt: null });
                  const website = checkpoint.previous?.websiteUrl || await websiteFor(id);
                  if (!website) throw Object.assign(new Error('Restaurant has no published website.'), { code: 'MENU_UNAVAILABLE', reason: 'no_website' });
                  const source = await collectSources(website, checkpoint.previous, { scrape, onProgress: logProgress,
                    onPageError: (error, pageUrl) => logProgress(`PAGE SKIPPED ${logText(row.name ?? id)} — ${logText(pageUrl)} — ${logText(error.message)}; continuing with available pages.`),
                  });
                  // Commit source text before analysis so failures and restarts do not require recollection.
                  await writeSources(row.restaurant_id, source);
                  checkpoint.sources = { ...source, placeId: id, name: row.name ?? id };
                  logProgress(`COLLECTED ${logText(row.name ?? id)} — ${checkpoint.sources.pages.length} source page${checkpoint.sources.pages.length === 1 ? '' : 's'} saved and ready.`);
                }
              }
            }
            ready.push(checkpoint.sources);
            notify();
          } catch (error) {
            if (DEFERRED.has(error.code)) { stopped = error; notify(); break; }
            finish(id, { status: error.code === 'MENU_UNAVAILABLE' ? 'unavailable' : 'failed' }, { error, stage: 'collection' });
          }
        }
      };
      const prefs = await preferences();
      const collectors = Promise.all(Array.from({ length: Math.min(3, rows.length) }, collect))
        .finally(() => { collectingDone = true; notify(); });
      function nextBatch() {
        // Replay a quota-paused request with the same order and membership. Gemini's
        // persisted overload fallback is keyed by the exact request fingerprint.
        const replay = rows.map((row) => checkpoints.get(row.google_place_id)?.batch).find(Boolean);
        if (replay) {
          const ids = replay.filter((id) => checkpoints.has(id));
          if (!ids.every((id) => ready.some((source) => source.placeId === id))) return null;
          return ids.map((id) => ready.splice(ready.findIndex((source) => source.placeId === id), 1)[0]);
        }
        return ready.length >= 5 || collectingDone ? ready.splice(0, 5) : null;
      }
      try {
        while (!stopped) {
          // Wait for five ready sources, or flush the final smaller group after collection.
          const sources = nextBatch();
          if (!sources) {
            await new Promise((resolve) => { wake = resolve; });
            continue;
          }
          if (!sources.length) break;
          const batch = sources.map((source) => source.placeId);
          for (const source of sources) {
            checkpoints.get(source.placeId).batch = batch;
            update(source.placeId, { status: 'analyzing', completed: 0, total: 0, retryAt: null });
          }
          await processBatch(sources, prefs, {
            generate, maxInputTokens: maxInputTokens(), onProgress: logProgress,
            onResult: async (outcome) => {
              const checkpoint = checkpoints.get(outcome.placeId);
              if (!checkpoint) return;
              if ([400, 401, 403, 404].includes(outcome.error?.httpStatus)) stopped = outcome.error;
              try {
                if (outcome.status === 'ready') {
                  const menu = checkpoint.savedOnly ? checkpoint.previous : outcome.menu;
                  await save(checkpoint.row, menu, outcome.analysis, { replaceMenu: !checkpoint.savedOnly,
                    placeId: checkpoint.savedOnly ? checkpoint.row.google_place_id : null });
                  finish(outcome.placeId, { status: 'ready', completed: menu.items.length, total: menu.items.length });
                  if (outcome.analysis.partial) logProgress(`PARTIAL ${logText(checkpoint.row.name ?? outcome.placeId)} — saved verified dishes; excluded dishes with unverifiable menu text.`);
                } else finish(outcome.placeId, { status: outcome.status }, { error: outcome.error, stage: outcome.stage ?? 'validation' });
              } catch (error) { finish(outcome.placeId, { status: 'failed' }, { error, stage: 'database save' }); }
            },
          });
          for (const source of sources) {
            if (checkpoints.has(source.placeId)) finish(source.placeId, { status: 'failed' });
          }
        }
      } catch (error) { stopped = error; }
      // Let in-flight scrapes finish saving their pages before requeuing any paused work.
      await collectors;
      if (stopped) throw stopped;
      for (const row of pending()) finish(row.google_place_id, { status: 'failed' });
    } catch (error) {
      if (DEFERRED.has(error.code)) return error;
      for (const row of pending()) finish(row.google_place_id, { status: 'failed' }, { error, stage: 'batch analysis' });
    }
  }
  function drain() {
    if (running) return running;
    if (paused && (!paused.retryAt || paused.retryAt > now())) return Promise.resolve();
    if (paused) logProgress('RESUMED — request budget is available; continuing unfinished restaurants.');
    paused = null;
    if (resumeTimer) clearTimeout(resumeTimer);
    running = (async () => {
      const { summarizePreparation, preparationSummaryText } = await import('../shared/preparation-status.mjs');
      const report = (group) => logProgress(preparationSummaryText(summarizePreparation(group.map((row) => row.google_place_id), statuses)));
      while (waiting.length) {
        const group = waiting.splice(0, 20);
        currentGroup = group.map((row) => row.google_place_id);
        const deferred = await prepare(group);
        if (deferred) {
          // Successful restaurants are already saved and removed from the checkpoint map.
          waiting.unshift(...group.filter((row) => checkpoints.has(row.google_place_id)));
          paused = deferred;
          for (const restaurant of waiting) update(restaurant.google_place_id, {
            status: deferred.code === 'GEMINI_BUDGET_CONFIG_REQUIRED' ? 'budget_setup_required' : 'waiting_for_budget',
            retryAt: deferred.retryAt ?? null,
          });
          logProgress(`PAUSED — ${deferred.retryAt ? `retry at ${new Date(deferred.retryAt).toISOString()}` : 'request budgets need configuration'}. ${waiting.length} restaurants waiting.`);
          report(group);
          break;
        }
        report(group);
      }
      if (!waiting.length && !paused) logProgress('Queue idle: all queued restaurant attempts have finished.');
    })().finally(() => {
      running = null;
      if (paused?.retryAt) {
        resumeTimer = setTimeout(() => { void drain(); }, Math.max(1, paused.retryAt - now() + 50));
        resumeTimer.unref?.();
      } else if (waiting.length && !paused) void drain();
    });
    return running;
  }
  function enqueue(restaurants) {
    for (const [id, job] of statuses) {
      if (!ACTIVE.has(job.status) && now() - job.updatedAt >= DAY) statuses.delete(id);
    }
    const preparations = {};
    let added = 0;
    for (const row of restaurants) {
      const id = row.google_place_id;
      const existing = statuses.get(id);
      const cooldown = ['unavailable', 'budget_input_too_large'].includes(existing?.status) ? DAY : RETRY_MS;
      if (!existing || (!ACTIVE.has(existing.status) && now() - existing.updatedAt >= cooldown)) {
        if (waiting.length >= 200) {
          preparations[id] = { status: 'busy' };
          logError(new Error('Queue is full; restaurant was not queued.'), logText(row.name ?? id));
          continue;
        }
        update(id, { status: paused ? paused.code === 'GEMINI_BUDGET_CONFIG_REQUIRED' ? 'budget_setup_required' : 'waiting_for_budget' : 'queued',
          retryAt: paused?.retryAt ?? null, completed: 0, total: 0, name: row.name ?? id });
        waiting.push(row);
        added += 1;
      }
      preparations[id] = status(id);
    }
    if (added) logProgress(`QUEUED ${added} restaurant${added === 1 ? '' : 's'} — ${waiting.length} waiting to be processed.`);
    void drain();
    return preparations;
  }
  return { enqueue, status, resume: drain, stop: () => { if (resumeTimer) clearTimeout(resumeTimer); }, whenIdle: () => running ?? Promise.resolve() };
}

module.exports = { createMenuQueue };
