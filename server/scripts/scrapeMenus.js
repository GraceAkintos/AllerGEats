// Menu scraper: reads the menus of the restaurants nearest downtown Springfield's square with
// Firecrawl and saves them in restaurant_menu / menu_item db

//   npm run scrape-menus                 the 10 restaurants (with websites) nearest the square
//   npm run scrape-menus -- --limit 110  a different number (ones checked in the last 30 days are skipped)
//   npm run scrape-menus -- --list       just list which restaurants it would do (no Firecrawl credits)
//   npm run scrape-menus -- --dry-run    print what would be saved, without touching the database
//   npm run scrape-menus -- --force      re-read menus even if they were checked recently
//
// Restaurants not yet in our restaurants table are added to it, the same way the map page saves
// them: keyed by Google place ID (a unique key), so a restaurant never gets two rows.
//
// Needs FIRECRAWL_API_KEY in server/.env, and a Google key: GOOGLE_MAPS_API_KEY in server/.env, or
// else the client's VITE_GOOGLE_MAPS_API_KEY in client/.env.
//
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const SQUARE = { latitude: 37.20856, longitude: -93.29224 }; // Park Central Square springfield MO
const REFRESH_DAYS = 30;     // menus checked more recently than this are skipped (unless use --force)
const MAX_ITEMS = 250;
const CREDIT_RESERVE = 50;   // stop while at least this many Firecrawl credits are left
const SCRAPE_GAP_MS = 6500;  // free plan allows 10 scrapes a minute
const ORDERING_SITES = /(^|\.)(toasttab|doordash|grubhub|ubereats|chownow|square\.site|squareup|order\.online|menufy|clover|spoton|olo|slicelife|beyondmenu)\.\w+$/i;
const SOCIAL_SITES = /(^|\.)(facebook|instagram|tiktok|x|twitter)\.com$/i;

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const LIMIT = Number(option('limit', 10));
const DRY_RUN = flag('dry-run');
const LIST_ONLY = flag('list');
const FORCE = flag('force');

const FIRECRAWL_KEY = process.env.FIRECRAWL_API_KEY;
const GOOGLE_KEY = process.env.GOOGLE_MAPS_API_KEY ?? readClientGoogleKey();

function readClientGoogleKey() {
  try {
    const env = fs.readFileSync(path.join(__dirname, '..', '..', 'client', '.env'), 'utf8');
    return env.match(/^VITE_GOOGLE_MAPS_API_KEY=(.*)$/m)?.[1].trim().replace(/^["']|["']$/g, '');
  } catch {
    return undefined;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const host = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
};
const clip = (value, max) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text ? text.slice(0, max) : null;
};


// Restaurants around the square, nearest first, with their websites. One search returns at most
// 20 places, so this searches from points in growing rings around the square (~0.3 mi apart) until
// it has `wanted` restaurants with websites.
async function nearbyRestaurants(wanted) {
  const STEP_LAT = 0.0045;
  const STEP_LNG = 0.0055;
  const found = new Map();
  const withWebsite = () => [...found.values()].filter((p) => p.websiteUri).length;
  for (let ring = 0; ring <= 6 && withWebsite() < wanted; ring += 1) {
    const points = [];
    for (let i = -ring; i <= ring; i += 1) {
      for (let j = -ring; j <= ring; j += 1) {
        if (Math.max(Math.abs(i), Math.abs(j)) === ring) points.push([i, j]);
      }
    }
    for (const [i, j] of points) {
      const center = { latitude: SQUARE.latitude + i * STEP_LAT, longitude: SQUARE.longitude + j * STEP_LNG };
      const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_KEY,
          'X-Goog-FieldMask': 'places.id,places.displayName,places.websiteUri,places.location',
        },
        body: JSON.stringify({
          includedPrimaryTypes: ['restaurant'],
          maxResultCount: 20,
          rankPreference: 'DISTANCE',
          locationRestriction: { circle: { center, radius: 1500 } },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(`Google Places: ${data.error?.status ?? res.status}`);
      for (const p of data.places ?? []) found.set(p.id, p);
    }
  }
  const miles = (p) => Math.hypot(p.location.latitude - SQUARE.latitude, (p.location.longitude - SQUARE.longitude) * 0.8) * 69;
  return [...found.values()]
    .map((p) => ({ placeId: p.id, name: p.displayName?.text ?? '', website: p.websiteUri ?? null, miles: miles(p) }))
    .sort((a, b) => a.miles - b.miles);
}

// ---------- Firecrawl ----------

let lastScrapeAt = 0;
async function firecrawl(endpoint, body) {
  if (endpoint === 'scrape') {
    await sleep(Math.max(0, lastScrapeAt + SCRAPE_GAP_MS - Date.now()));
    lastScrapeAt = Date.now();
  }
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(`https://api.firecrawl.dev/v2/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${FIRECRAWL_KEY}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 && attempt < 4) { // rate limited (free plan: 10 scrapes a minute)
      console.log('    rate limited, waiting 15s…');
      await sleep(15000);
      continue;
    }
    if (res.status === 402) throw new Error('Firecrawl: out of credits');
    if (!res.ok || data.success === false) throw new Error(`Firecrawl ${endpoint}: ${data.error ?? res.status}`);
    return data;
  }
}

async function remainingCredits() {
  const res = await fetch('https://api.firecrawl.dev/v2/team/credit-usage', { headers: { Authorization: `Bearer ${FIRECRAWL_KEY}` } });
  const data = await res.json().catch(() => ({}));
  return data.data?.remainingCredits ?? null;
}

// The page on the restaurant's own site most likely to be its menu (or a PDF / ordering link).
async function findMenuUrl(website) {
  const { links = [] } = await firecrawl('map', { url: website, search: 'menu', limit: 30 });
  const siteHost = host(website);
  const isMenu = (l) => /menu/i.test(l.url) || /\bmenu/i.test(l.title ?? '');
  const candidates = links.filter(isMenu);
  return (
    candidates.find((l) => host(l.url).endsWith(siteHost) && /\.pdf($|\?)/i.test(l.url))
    ?? candidates.find((l) => host(l.url).endsWith(siteHost))
    ?? candidates.find((l) => ORDERING_SITES.test(host(l.url)))
  )?.url ?? null;
}

const MENU_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          section: { type: 'string', description: 'The menu heading the item is under, e.g. "Starters". Empty if none.' },
          name: { type: 'string', description: 'The dish or drink name exactly as written.' },
          description: { type: 'string', description: 'The description/ingredients exactly as written. Empty if none.' },
          dietaryLabels: {
            type: 'array',
            items: { type: 'string' },
            description: 'Only labels printed next to this item, like "GF", "V", "Vegan", "Spicy". Empty if none.',
          },
        },
        required: ['name'],
      },
    },
    allergyStatement: {
      type: 'string',
      description: 'A statement about food allergies, gluten or cross-contact/shared equipment, copied word for word. '
        + 'Ignore the standard "consuming raw or undercooked meats…" food-safety warning. Empty if none.',
    },
  },
  required: ['items'],
};
const MENU_PROMPT = 'This is a restaurant web page. List every food and drink item on its menu exactly as written. '
  + 'Do not invent, guess or summarize items. If the page has no menu items, return an empty items list.';

// Reads the menu page: always its text (for the fingerprint), plus the dishes when `withItems`.
async function readMenu(url, withItems) {
  const formats = withItems ? ['markdown', { type: 'json', schema: MENU_SCHEMA, prompt: MENU_PROMPT }] : ['markdown'];
  const { data } = await firecrawl('scrape', { url, formats, onlyMainContent: true, timeout: 90000 });
  return {
    hash: createHash('sha256').update(data.markdown ?? '').digest('hex'),
    menu: data.json ?? null,
  };
}

// ---------- Database ----------

async function saveMenu(db, restaurantId, menu) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      `INSERT INTO restaurant_menu (restaurant_id, website_url, menu_url, source, allergy_statement, content_hash, scraped_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE website_url = VALUES(website_url), menu_url = VALUES(menu_url), source = VALUES(source),
         allergy_statement = VALUES(allergy_statement), content_hash = VALUES(content_hash), scraped_at = VALUES(scraped_at),
         checked_at = CURRENT_TIMESTAMP`,
      [restaurantId, menu.websiteUrl, menu.menuUrl, menu.source, menu.allergyStatement, menu.hash, menu.scrapedAt],
    );
    await connection.query('DELETE FROM menu_item WHERE restaurant_id = ?', [restaurantId]);
    if (menu.items.length > 0) {
      await connection.query(
        'INSERT INTO menu_item (restaurant_id, section, name, description, dietary_labels, sort_order) VALUES ?',
        [menu.items.map((item, i) => [restaurantId, item.section, item.name, item.description, item.labels, i])],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// ---------- One restaurant ----------

async function scrapeRestaurant(db, restaurant, existing) {
  const base = { websiteUrl: clip(restaurant.website, 500), menuUrl: null, allergyStatement: null, hash: null, scrapedAt: null, items: [] };
  const siteHost = host(restaurant.website);

  // Social pages aren't menus; ordering sites are linked to, never scraped.
  if (SOCIAL_SITES.test(siteHost)) return { ...base, source: 'none', summary: 'no menu (social media page only)' };
  if (ORDERING_SITES.test(siteHost)) return { ...base, source: 'link', menuUrl: base.websiteUrl, summary: `link only (${siteHost})` };

  const menuUrl = (await findMenuUrl(restaurant.website)) ?? restaurant.website;
  if (ORDERING_SITES.test(host(menuUrl))) {
    return { ...base, source: 'link', menuUrl: clip(menuUrl, 500), summary: `link only (${host(menuUrl)})` };
  }

  // A menu we've read before: fetch just its text (1 credit) and only re-read the dishes if it changed.
  if (existing?.source === 'scraped' && existing.menu_url === menuUrl && existing.content_hash) {
    const { hash } = await readMenu(menuUrl, false);
    if (hash === existing.content_hash) return { unchanged: true, summary: 'unchanged since last time' };
  }

  const { hash, menu } = await readMenu(menuUrl, true);
  const items = (menu?.items ?? [])
    .filter((item) => clip(item?.name, 200))
    .slice(0, MAX_ITEMS)
    .map((item) => ({
      section: clip(item.section, 100),
      name: clip(item.name, 200),
      description: clip(item.description, 1000),
      labels: clip((item.dietaryLabels ?? []).filter((l) => typeof l === 'string').join(', '), 100),
    }));
  const allergyStatement = clip(menu?.allergyStatement, 1000);

  // Found a page but couldn't read dishes from it (e.g. the menu is a photo): keep it as a link.
  if (items.length === 0) {
    const isOwnMenuPage = menuUrl !== restaurant.website;
    return {
      ...base, source: isOwnMenuPage ? 'link' : 'none', menuUrl: isOwnMenuPage ? clip(menuUrl, 500) : null, allergyStatement, hash,
      summary: isOwnMenuPage ? 'menu page found but no readable dishes, saved as a link' : 'no menu found on the website',
    };
  }
  return {
    ...base, source: 'scraped', menuUrl: clip(menuUrl, 500), allergyStatement, hash, scrapedAt: new Date(), items,
    summary: `${items.length} dishes${allergyStatement ? ' + allergy statement' : ''}`,
  };
}

// ---------- Main ----------

async function main() {
  if (!FIRECRAWL_KEY) throw new Error('FIRECRAWL_API_KEY is missing from server/.env');
  if (!GOOGLE_KEY) throw new Error('No Google key: set GOOGLE_MAPS_API_KEY in server/.env (or VITE_GOOGLE_MAPS_API_KEY in client/.env)');
  const db = require('../db');

  console.log(`Finding the ${LIMIT} restaurants with websites nearest the square${DRY_RUN ? ' (dry run: nothing is saved)' : ''}…`);
  const chosen = (await nearbyRestaurants(LIMIT)).filter((r) => r.website).slice(0, LIMIT);

  const [rows] = await db.query(
    'SELECT restaurant_id, google_place_id FROM restaurants WHERE google_place_id IN (?)',
    [chosen.map((r) => r.placeId)],
  );
  const idByPlace = new Map(rows.map((r) => [r.google_place_id, r.restaurant_id]));
  const missing = chosen.filter((r) => !idByPlace.has(r.placeId));

  if (LIST_ONLY) {
    chosen.forEach((r, i) => console.log(`${String(i + 1).padStart(3)}. ${r.name} (${r.miles.toFixed(2)} mi)${idByPlace.has(r.placeId) ? '' : '  [new to our database]'}`));
    console.log(`${chosen.length} restaurants, ${missing.length} not in our database yet. Nothing was scraped or saved.`);
    await db.end();
    return;
  }

  // Add the ones we don't have yet, exactly like the map page does: keyed by the unique Google
  // place ID, so a restaurant someone opens on the map later reuses this row (and vice versa).
  if (missing.length > 0 && !DRY_RUN) {
    await db.query(
      'INSERT INTO restaurants (google_place_id, name) VALUES ? ON DUPLICATE KEY UPDATE name = VALUES(name)',
      [missing.map((r) => [r.placeId, r.name.trim().slice(0, 100)])],
    );
    const [added] = await db.query(
      'SELECT restaurant_id, google_place_id FROM restaurants WHERE google_place_id IN (?)',
      [missing.map((r) => r.placeId)],
    );
    added.forEach((r) => idByPlace.set(r.google_place_id, r.restaurant_id));
    console.log(`Added ${missing.length} restaurants to our database.`);
  }
  const usable = chosen.filter((r) => idByPlace.has(r.placeId));

  const existingRows = DRY_RUN || usable.length === 0 ? [] : (await db.query(
    'SELECT * FROM restaurant_menu WHERE restaurant_id IN (?)', [usable.map((r) => idByPlace.get(r.placeId))],
  ))[0];
  const existingById = new Map(existingRows.map((m) => [m.restaurant_id, m]));

  let credits = await remainingCredits();
  if (credits != null) console.log(`Firecrawl credits left: ${credits}`);
  const counts = { scraped: 0, link: 0, none: 0, unchanged: 0, skipped: 0, failed: 0 };

  for (const [i, restaurant] of usable.entries()) {
    // Check the balance every 10 restaurants and stop before running out.
    if (i > 0 && i % 10 === 0) {
      credits = await remainingCredits();
      console.log(`  (credits left: ${credits ?? 'unknown'})`);
    }
    if (credits != null && credits < CREDIT_RESERVE) {
      console.log(`Stopping: fewer than ${CREDIT_RESERVE} Firecrawl credits left.`);
      break;
    }
    const restaurantId = idByPlace.get(restaurant.placeId);
    const existing = existingById.get(restaurantId);
    const label = `${i + 1}. ${restaurant.name} (${restaurant.miles.toFixed(2)} mi)`;
    const fresh = existing && Date.now() - new Date(existing.checked_at).getTime() < REFRESH_DAYS * 864e5;
    if (fresh && !FORCE) {
      console.log(`${label}: checked ${new Date(existing.checked_at).toLocaleDateString()}, skipping (use --force to re-read)`);
      counts.skipped += 1;
      continue;
    }
    try {
      const menu = await scrapeRestaurant(db, restaurant, existing);
      console.log(`${label}: ${menu.summary}`);
      counts[menu.unchanged ? 'unchanged' : menu.source] += 1;
      if (DRY_RUN) {
        if (menu.items?.length) menu.items.slice(0, 3).forEach((item) => console.log(`     - ${item.name}${item.labels ? ` [${item.labels}]` : ''}`));
        if (menu.allergyStatement) console.log(`     allergy statement: "${menu.allergyStatement.slice(0, 120)}"`);
      } else if (menu.unchanged) {
        await db.query('UPDATE restaurant_menu SET checked_at = CURRENT_TIMESTAMP WHERE restaurant_id = ?', [restaurantId]);
      } else {
        await saveMenu(db, restaurantId, menu);
      }
    } catch (error) {
      console.log(`${label}: FAILED, ${error.sqlMessage ?? error.message}`);
      counts.failed += 1;
      if (/out of credits/.test(error.message)) break;
    }
  }
  console.log(`\nDone. Scraped ${counts.scraped}, link only ${counts.link}, no menu ${counts.none}, `
    + `unchanged ${counts.unchanged}, skipped (recent) ${counts.skipped}, failed ${counts.failed}.`);
  const left = await remainingCredits();
  if (left != null) console.log(`Firecrawl credits left: ${left}`);
  await db.end();
}

main().catch((error) => {
  console.error(error.sqlMessage ?? error.message);
  process.exit(1);
});
