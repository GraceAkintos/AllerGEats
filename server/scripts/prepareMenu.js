// Prepare selected demo restaurants outside the user request path. See README for commands.
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { generateJson } = require('../gemini');
const { getGeminiBudget, readBudget } = require('../gemini-budget');
const { analyzeMenu, analysisForMenu } = require('../menu-analysis');
const { menuForPlace } = require('../menus');
const { listAllergens } = require('../allergens');
const { collectMenu, savePrepared, ensureMenuAnalysisTable } = require('../menu-preparation');

const args = process.argv.slice(2);
const flag = (key) => args.includes(`--${key}`);
const option = (key) => {
  const index = args.indexOf(`--${key}`);
  if (index < 0) return null;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`--${key} needs a value.`);
  return value;
};

async function main() {
  if (flag('check')) {
    for (const key of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'FIRECRAWL_API_KEY']) {
      const value = process.env[key];
      console.log(`${key}: ${value && !value.startsWith('replace-with-') ? 'configured' : 'not configured'}`);
    }
    console.log(`FALLBACK_GEMINI_MODEL: ${process.env.FALLBACK_GEMINI_MODEL ? 'configured' : 'not configured'}`);
    try { console.log('Gemini request budgets:', readBudget()); }
    catch { console.log('Gemini requests: paused until RPM, TPM and RPD budgets are configured.'); }
    return;
  }
  if (flag('help') || !args.length) {
    console.log('npm run prepare-menu -- --check | --migrate | --list\nSelect --name "Exact name" or --place GOOGLE_PLACE_ID, then optionally:\n  --menu-url URL   collect fresh text with Firecrawl, then extract and analyze with Gemini\n  --dry-run        print analysis without saving (still uses API quota)\n  --show           inspect saved findings without calling either API\nWithout --menu-url, analyze the existing saved menu. Validated results become available immediately after saving.');
    return;
  }
  if (flag('approve')) throw new Error('--approve is no longer needed. Validated AI menu analysis is published automatically.');
  const db = require('../db');
  try {
    if (flag('migrate')) {
      await ensureMenuAnalysisTable(db);
      console.log('Menu analysis table is ready.');
      return;
    }
    if (flag('list')) {
      const [rows] = await db.query(`SELECT r.google_place_id AS placeId, r.name, m.menu_url AS menuUrl,
        m.scraped_at AS collectedAt, COUNT(i.restaurant_id) AS items
        FROM restaurants r LEFT JOIN restaurant_menu m ON m.restaurant_id = r.restaurant_id
        LEFT JOIN menu_item i ON i.restaurant_id = r.restaurant_id WHERE r.google_place_id IS NOT NULL
        GROUP BY r.restaurant_id, r.google_place_id, r.name, m.menu_url, m.scraped_at ORDER BY r.name`);
      console.log(JSON.stringify(rows, null, 2));
      return;
    }
    const placeId = option('place');
    const name = option('name');
    if (Boolean(placeId) === Boolean(name)) throw new Error('Choose exactly one --place or --name. Use --list to see restaurants.');
    if (flag('show') && (flag('dry-run') || option('menu-url'))) throw new Error('Run --show separately from analysis.');
    const [rows] = await db.query(`SELECT restaurant_id, google_place_id, name FROM restaurants WHERE ${placeId ? 'google_place_id' : 'name'} = ?`, [placeId || name]);
    if (rows.length !== 1) throw new Error('Restaurant missing or ambiguous. Open it in the app first, then use its --place ID from --list.');
    const restaurant = rows[0];
    let menu = await menuForPlace(db, restaurant.google_place_id, { includeAnalysis: false });
    if (flag('show')) {
      if (!menu) throw new Error('No menu is saved.');
      const analysis = await analysisForMenu(db, restaurant.restaurant_id, menu);
      if (!analysis) throw new Error('No analysis for the current menu. Prepare it first.');
      console.log(JSON.stringify({ restaurant: restaurant.name, menu, analysis }, null, 2));
      return;
    }
    await getGeminiBudget().check();
    const url = option('menu-url');
    if (url) menu = await collectMenu(url, menu);
    const analysis = await analyzeMenu(menu, await listAllergens(db), generateJson, {
      onProgress: ({ completed, total }) => console.error(`Analyzed ${completed}/${total} menu items…`),
    });
    console.log(JSON.stringify({ restaurant: restaurant.name, source: menu.menuUrl, analysis }, null, 2));
    if (!flag('dry-run')) {
      await savePrepared(db, restaurant.restaurant_id, menu, analysis, { replaceMenu: Boolean(url), placeId: restaurant.google_place_id });
      console.log('Validated AI menu analysis is saved and available in the app. Reload to refresh cached menus.');
    }
  } finally { await db.end(); }
}

if (require.main === module) main().catch((error) => {
  console.error(error.code && error.code !== 'MENU_TEXT_MISMATCH' && !error.code.startsWith('GEMINI_') ? `Preparation failed (${error.code}). Check database setup and credentials.` : error.message);
  process.exitCode = 1;
});
module.exports = { collectMenu, savePrepared };
