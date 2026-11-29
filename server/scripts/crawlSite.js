// Site crawler from the command line (the crawler itself is in server/crawler).
//
//   npm run crawl -- --migrate              create the crawler's tables (safe to run again)
//   npm run crawl -- --name "Craft Sushi"   crawl one restaurant, found by name in our database
//   npm run crawl -- --place <placeId>      crawl one restaurant by its Google place ID
//   npm run crawl -- --due --limit 5        refresh the restaurants whose saved data is most overdue
//   npm run crawl -- --show --name "…"      print what is saved for a restaurant (no crawling)
//
// Add to a crawl:
//   --dry-run        save nothing; print what would be saved
//   --free           spend no Firecrawl credits: discovery and keyword rules only
//   --force          extract pages again even if they haven't changed
//   --url <website>  use this website instead of the saved one
//   --max-credits N  Firecrawl credits this run may use in total (default 25 per restaurant)
//   --json           print the full report as JSON
//
// Needs FIRECRAWL_API_KEY in server/.env (not for --free, --show or --migrate).
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { crawlRestaurant, resolveRestaurant, LIMITS } = require('../crawler/crawl');
const store = require('../crawler/store');

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};

async function migrate(db) {
  const file = path.join(__dirname, '..', 'sql', '2026-11-15_site_crawler.sql');
  const sql = fs.readFileSync(file, 'utf8').replace(/^\s*--.*$/gm, '').replace(/\s--\s.*$/gm, '');
  const statements = sql.split(';').map((s) => s.trim()).filter(Boolean);
  for (const statement of statements) {
    await db.query(statement);
    console.log(`ok: ${statement.match(/CREATE TABLE IF NOT EXISTS (\w+)/i)?.[1] ?? statement.slice(0, 60)}`);
  }
  console.log(`Ran ${statements.length} statements from ${path.basename(file)}.`);
}

// Restaurants to crawl, from --place, --name or --due.
async function chosenRestaurants(db) {
  if (option('place')) return [await resolveRestaurant(db, option('place'))];
  if (option('name')) {
    const [rows] = await db.query(
      'SELECT google_place_id, name FROM restaurants WHERE name LIKE ? AND google_place_id IS NOT NULL ORDER BY (name = ?) DESC, restaurant_id LIMIT 10',
      [`%${option('name')}%`, option('name')],
    );
    if (rows.length === 0) throw new Error(`No restaurant in our database has "${option('name')}" in its name.`);
    if (rows.length > 1) console.log(`${rows.length} restaurants match; using the first: ${rows.map((r) => r.name).join(' | ')}`);
    return [await resolveRestaurant(db, rows[0].google_place_id)];
  }
  if (flag('due')) {
    const rows = await store.dueRestaurants(db, Number(option('limit', 5)));
    return rows.map((row) => ({ restaurantId: row.restaurant_id, name: row.name, placeId: row.google_place_id, website: row.website_url }));
  }
  throw new Error('Say which restaurant: --name "…", --place <placeId>, or --due. See the top of scripts/crawlSite.js.');
}

function printReport(report) {
  const s = report.itemStatuses;
  console.log(`\n${report.restaurant}: ${report.status.toUpperCase()}${report.error ? ` (${report.error})` : ''}`);
  console.log(`  website            ${report.website}`);
  console.log(`  pages discovered   ${report.pagesDiscovered}`);
  console.log(`  pages read         ${report.pagesScraped}  (AI-extracted ${report.pagesExtracted}, unchanged ${report.pagesUnchanged})`);
  console.log(`  pages skipped      ${report.pagesSkipped}`);
  console.log(`  unsupported        ${report.unsupported.length}`);
  console.log(`  menu items         ${report.items}`);
  console.log(`  tree nut statuses  contains ${s.contains}, explicit free claim ${s.explicit_free_claim}, possible ${s.possible}, unknown ${s.unknown}`);
  console.log(`  allergy statements ${report.statements}`);
  console.log(`  allergen findings  ${report.findings}  (item findings other than unknown, plus statements)`);
  if (report.saved) console.log(`  saved in database  ${report.saved.items} menu items, ${report.saved.findings} allergen findings (including results kept from unchanged pages)`);
  console.log(`  Firecrawl credits  ~${report.credits.used} estimated${report.credits.measured != null ? `, ${report.credits.measured} by account balance` : ''}`
    + `${report.credits.calls.length ? `  [${report.credits.calls.map((c) => `${c.what} ${c.credits}`).join(', ')}]` : ''}`);
  console.log(`  time               ${report.seconds}s${report.limitReached ? `  (stopped early: ${report.limitReached})` : ''}`);
  console.log('  pages:');
  for (const p of report.pages) {
    const found = p.items != null ? `  -> ${p.items} items, ${p.statements ?? 0} statements` : p.statements ? `  -> ${p.statements} statements` : '';
    console.log(`    [${p.status}] ${p.type}/${p.format} depth ${p.depth}  ${p.url}${found}${p.reason ? `\n        ${p.reason}` : ''}`);
  }
  const ignored = Object.entries(report.linksIgnored);
  if (ignored.length) console.log(`  links ignored: ${ignored.map(([reason, n]) => `${n} ${reason}`).join('; ')}`);
  for (const e of report.errors) console.log(`  error: ${e.url}: ${e.error}`);
  if (report.dropped.length) console.log(`  dropped by the checks: ${report.dropped.length}  e.g. ${report.dropped.slice(0, 3).map((d) => `${d.what} (${d.reason})`).join('; ')}`);
  if (report.missed.length) console.log(`  allergy-looking lines to check by hand: ${report.missed.length}  e.g. "${report.missed[0].line.slice(0, 120)}"`);
  for (const page of report.found ?? []) {
    console.log(`  found on ${page.url}:`);
    for (const item of page.items) {
      for (const f of item.findings.filter((x) => x.status !== 'unknown')) {
        console.log(`    ${f.status} [${f.basis}, ${f.detectedBy}] ${item.name}${f.terms.length ? ` (${f.terms.join(', ')})` : ''}${f.quote ? `: "${f.quote.slice(0, 110)}"` : ''}${f.reason ? ` — ${f.reason}` : ''}`);
      }
    }
    for (const st of page.statements) console.log(`    statement [${st.allergen} / ${st.category}, ${st.detectedBy}]: "${st.statement.slice(0, 160)}"`);
  }
}

function printSaved(info) {
  if (!info.crawl) { console.log(`${info.name}: never crawled.`); return; }
  console.log(`${info.name}: ${info.crawl.status}, last success ${info.crawl.lastSuccessAt?.toISOString?.() ?? 'never'}, next refresh ${info.crawl.nextRefreshAt?.toISOString?.() ?? '-'}`);
  console.log(`  ${info.pages.length} pages saved, ${info.items.length} menu items, ${info.statements.length} statements, ${info.pendingReview} findings awaiting review`);
  for (const p of info.pages) console.log(`    [${p.status}] ${p.page_type}/${p.format}  ${p.url}${p.status_reason ? `  (${p.status_reason})` : ''}`);
  for (const item of info.items.filter((i) => i.status !== 'unknown')) {
    console.log(`    #${item.findingId} ${item.allergen}: ${item.status} [${item.basis}, ${item.detectedBy}, ${item.reviewStatus}] ${item.name}${item.evidenceQuote ? `: "${item.evidenceQuote.slice(0, 100)}"` : ''}${item.reason ? ` (${item.reason})` : ''}\n        source: ${item.sourceUrl}`);
  }
  for (const st of info.statements) console.log(`    statement #${st.statementId} [${st.allergen} / ${st.category}, ${st.detectedBy}, ${st.reviewStatus}]: "${st.statement.slice(0, 140)}"\n        source: ${st.sourceUrl}`);
}

async function main() {
  const db = require('../db');
  try {
    if (flag('migrate')) return await migrate(db);
    const restaurants = await chosenRestaurants(db);
    if (flag('show')) {
      for (const r of restaurants) printSaved(await store.allergyInfoForPlace(db, r.placeId, { review: 'all' }));
      return;
    }
    if (!flag('free') && !process.env.FIRECRAWL_API_KEY) throw new Error('FIRECRAWL_API_KEY is missing from server/.env (or use --free)');
    let budget = option('max-credits') ? Number(option('max-credits')) : null;
    if (restaurants.length === 0) console.log('No restaurants are due for a refresh.');
    for (const restaurant of restaurants) {
      if (option('url')) restaurant.website = option('url');
      if (budget != null && budget < 6 && !flag('free')) { console.log(`Stopping: only ${budget} of the allowed credits left.`); break; }
      const report = await crawlRestaurant(db, restaurant, {
        dryRun: flag('dry-run'), force: flag('force'), noFirecrawl: flag('free'), log: console.log,
        limits: budget != null ? { maxCredits: Math.min(LIMITS.maxCredits, budget) } : {},
      });
      if (flag('json')) console.log(JSON.stringify(report, null, 2));
      else printReport(report);
      if (budget != null) budget -= Math.max(report.credits.used, report.credits.measured ?? 0);
    }
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(error.sqlMessage ?? error.message);
  process.exit(1);
});
