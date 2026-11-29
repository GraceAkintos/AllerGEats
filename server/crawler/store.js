// Database reads and writes for the site crawler (tables in sql/2026-11-15_site_crawler.sql).
const { clip } = require('../scripts/scrapeMenus');
const { ALLERGEN_RULES, classifyItem } = require('./allergenRules');

const ITEM_ALLERGENS = Object.keys(ALLERGEN_RULES);

// ---------- Crawl state ----------

// Marks a restaurant's crawl as running. Returns false if one is already running (started within
// the last 15 minutes: an older "running" row is from a crawl that died and is taken over).
async function beginCrawl(db, restaurantId, websiteUrl) {
  const website = clip(websiteUrl, 500);
  const [created] = await db.query(
    "INSERT IGNORE INTO restaurant_crawl (restaurant_id, website_url, status, started_at) VALUES (?, ?, 'running', CURRENT_TIMESTAMP)",
    [restaurantId, website],
  );
  if (created.affectedRows > 0) return true;
  const [taken] = await db.query(
    `UPDATE restaurant_crawl SET status = 'running', started_at = CURRENT_TIMESTAMP, finished_at = NULL, website_url = ?
      WHERE restaurant_id = ? AND NOT (status = 'running' AND started_at > CURRENT_TIMESTAMP - INTERVAL 15 MINUTE)`,
    [website, restaurantId],
  );
  return taken.affectedRows > 0; // no row matched: another crawl of this restaurant is running
}

// Records how a crawl ended. A failure is retried later, waiting longer each time (1, 2, 4 … up
// to 14 days), so a broken site is not fetched over and over.
async function finishCrawl(db, restaurantId, { status, error, report, refreshDays, startedAt }) {
  if (status !== 'failed') {
    // Bookkeeping rows from earlier crawls for pages this crawl no longer came across (and that
    // hold no items or statements) are cleared out. Pages with saved findings are always kept.
    await db.query(
      `DELETE FROM crawl_page
        WHERE restaurant_id = ? AND last_seen_at < ?
          AND NOT EXISTS (SELECT 1 FROM crawl_menu_item i WHERE i.page_id = crawl_page.page_id)
          AND NOT EXISTS (SELECT 1 FROM crawl_statement s WHERE s.page_id = crawl_page.page_id)`,
      [restaurantId, new Date(startedAt - 5000)],
    );
  }
  // What is saved for the restaurant now, including results kept from unchanged pages.
  const [[saved]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM crawl_menu_item WHERE restaurant_id = ?) AS items,
            (SELECT COUNT(*) FROM crawl_item_allergen WHERE restaurant_id = ? AND status <> 'unknown')
          + (SELECT COUNT(*) FROM crawl_statement WHERE restaurant_id = ?) AS findings`,
    [restaurantId, restaurantId, restaurantId],
  );
  report.saved = { items: Number(saved.items), findings: Number(saved.findings) };
  const counts = [report.pagesDiscovered, report.pagesScraped, report.pagesSkipped, report.saved.items, report.saved.findings, report.credits.used];
  const json = JSON.stringify(report);
  if (status === 'failed') {
    await db.query(
      `UPDATE restaurant_crawl SET status = 'failed', finished_at = CURRENT_TIMESTAMP, failed_attempts = failed_attempts + 1,
         next_refresh_at = CURRENT_TIMESTAMP + INTERVAL LEAST(POW(2, failed_attempts - 1), 14) DAY,
         pages_discovered = ?, pages_scraped = ?, pages_skipped = ?, items_found = ?, findings_found = ?, firecrawl_credits = ?,
         last_error = ?, report = ?
       WHERE restaurant_id = ?`,
      [...counts, clip(error, 2000), json, restaurantId],
    );
    return;
  }
  await db.query(
    `UPDATE restaurant_crawl SET status = ?, finished_at = CURRENT_TIMESTAMP, last_success_at = CURRENT_TIMESTAMP, failed_attempts = 0,
       next_refresh_at = CURRENT_TIMESTAMP + INTERVAL ? DAY,
       pages_discovered = ?, pages_scraped = ?, pages_skipped = ?, items_found = ?, findings_found = ?, firecrawl_credits = ?,
       last_error = ?, report = ?
     WHERE restaurant_id = ?`,
    [status, refreshDays, ...counts, clip(error, 2000), json, restaurantId],
  );
}

// The pages saved for a restaurant by earlier crawls, by url_hash.
async function savedPages(db, restaurantId) {
  const [rows] = await db.query(
    `SELECT page_id, url_hash, url, status, content_hash, extraction_status, extraction_version, failed_attempts, last_fetched_at, fetched_via
       FROM crawl_page WHERE restaurant_id = ?`,
    [restaurantId],
  );
  return new Map(rows.map((row) => [row.url_hash, row]));
}

// ---------- Pages and what was found on them ----------

// Saves one page record, and (when given) replaces what was extracted from it. One transaction per
// page, so a page's items, findings and statements always match its saved text.
//   page.items / page.statements: arrays to save, or undefined to leave what's saved untouched.
async function savePage(db, restaurantId, page) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const now = new Date();
    const fetched = page.attempted ? now : null;
    await connection.query(
      `INSERT INTO crawl_page
         (restaurant_id, url, url_hash, final_url, found_on, link_text, title, depth, is_external, page_type, format, relevance,
          status, status_reason, http_status, fetched_via, content_hash, content, extraction_status, extraction_version,
          extraction_error, failed_attempts, last_seen_at, last_fetched_at, last_changed_at, extracted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) AS new
       ON DUPLICATE KEY UPDATE
         final_url = new.final_url, found_on = COALESCE(new.found_on, crawl_page.found_on),
         link_text = COALESCE(new.link_text, crawl_page.link_text), title = COALESCE(new.title, crawl_page.title),
         depth = new.depth, is_external = new.is_external, page_type = new.page_type, format = new.format, relevance = new.relevance,
         status = new.status, status_reason = new.status_reason, http_status = COALESCE(new.http_status, crawl_page.http_status),
         fetched_via = COALESCE(new.fetched_via, crawl_page.fetched_via),
         last_changed_at = IF(new.content_hash IS NOT NULL AND NOT (new.content_hash <=> crawl_page.content_hash), new.last_seen_at, crawl_page.last_changed_at),
         content_hash = COALESCE(new.content_hash, crawl_page.content_hash),
         content = COALESCE(new.content, crawl_page.content),
         extraction_status = new.extraction_status,
         extraction_version = COALESCE(new.extraction_version, crawl_page.extraction_version),
         extraction_error = new.extraction_error,
         failed_attempts = new.failed_attempts, last_seen_at = new.last_seen_at,
         last_fetched_at = COALESCE(new.last_fetched_at, crawl_page.last_fetched_at),
         extracted_at = COALESCE(new.extracted_at, crawl_page.extracted_at)`,
      [
        restaurantId, clip(page.url, 1000), page.hash, page.finalUrl && page.finalUrl !== page.url ? clip(page.finalUrl, 1000) : null,
        clip(page.foundOn, 1000), clip(page.linkText, 300), clip(page.title, 300), page.depth, page.external ? 1 : 0,
        page.type, page.format, Math.max(-32000, Math.min(32000, Math.round(page.relevance ?? 0))),
        page.status, clip(page.reason, 300), page.httpStatus ?? null, page.via ?? null, page.contentHash ?? null,
        page.content ? page.content.slice(0, 400000) : null, page.extractionStatus, page.extractionVersion ?? null,
        clip(page.extractionError, 500), page.failedAttempts ?? 0, now, fetched, page.contentHash ? now : null,
        page.items ? now : null,
      ],
    );
    const [[{ page_id: pageId }]] = await connection.query(
      'SELECT page_id FROM crawl_page WHERE restaurant_id = ? AND url_hash = ?',
      [restaurantId, page.hash],
    );
    if (page.items) await replaceItems(connection, restaurantId, pageId, page.items);
    if (page.statements) await replaceStatements(connection, restaurantId, pageId, page.statements, page.items ? null : 'keyword_rule');
    await connection.commit();
    return pageId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Replaces a page's menu items and their allergen findings. A finding an admin already reviewed
// keeps that decision if it comes back exactly the same (same item, allergen, status and quote).
async function replaceItems(connection, restaurantId, pageId, items) {
  const findingKey = (name, f) => [name, f.allergen_key ?? f.allergen, f.status, f.evidence_quote ?? f.quote ?? ''].join('\u0000');
  const [reviewed] = await connection.query(
    `SELECT i.name, a.allergen_key, a.status, a.evidence_quote, a.review_status, a.reviewed_by, a.reviewed_at
       FROM crawl_item_allergen a JOIN crawl_menu_item i ON i.item_id = a.item_id
      WHERE i.page_id = ? AND a.review_status <> 'pending' FOR UPDATE`,
    [pageId],
  );
  const decisions = new Map(reviewed.map((row) => [findingKey(row.name, row), row]));
  await connection.query('DELETE FROM crawl_menu_item WHERE page_id = ?', [pageId]); // findings go with them (cascade)
  if (items.length === 0) return;
  await connection.query(
    `INSERT INTO crawl_menu_item (restaurant_id, page_id, section, name, description, ingredients, price, dietary_labels, allergen_note, sort_order)
     VALUES ?`,
    [items.map((item, i) => [
      restaurantId, pageId, item.section, item.name, item.description,
      clip(item.ingredients.join(', '), 1000), item.price, item.labels, item.allergenNote, i,
    ])],
  );
  const [saved] = await connection.query('SELECT item_id, sort_order FROM crawl_menu_item WHERE page_id = ?', [pageId]);
  const idByOrder = new Map(saved.map((row) => [row.sort_order, row.item_id]));
  const rows = items.flatMap((item, i) => item.findings.map((f) => {
    const decision = decisions.get(findingKey(item.name, f));
    return [
      idByOrder.get(i), restaurantId, f.allergen, f.status, clip(f.terms.join(', '), 300), clip(f.quote, 1000), clip(f.reason, 500),
      f.basis, f.detectedBy, decision?.review_status ?? 'pending', decision?.reviewed_by ?? null, decision?.reviewed_at ?? null,
    ];
  }));
  if (rows.length > 0) {
    await connection.query(
      `INSERT INTO crawl_item_allergen
         (item_id, restaurant_id, allergen_key, status, matched_terms, evidence_quote, reason, basis, detected_by, review_status, reviewed_by, reviewed_at)
       VALUES ?`,
      [rows],
    );
  }
}

// Replaces a page's statements (all of them, or only those from `onlyDetectedBy`), keeping review
// decisions for statements that come back word for word.
async function replaceStatements(connection, restaurantId, pageId, statements, onlyDetectedBy) {
  const key = (s) => [s.allergen_key ?? s.allergen, s.category, s.statement].join('\u0000');
  const filter = onlyDetectedBy ? ' AND detected_by = ?' : '';
  const params = onlyDetectedBy ? [pageId, onlyDetectedBy] : [pageId];
  const [old] = await connection.query(
    `SELECT allergen_key, category, statement, review_status, reviewed_by, reviewed_at FROM crawl_statement WHERE page_id = ?${filter} FOR UPDATE`,
    params,
  );
  const decisions = new Map(old.filter((row) => row.review_status !== 'pending').map((row) => [key(row), row]));
  await connection.query(`DELETE FROM crawl_statement WHERE page_id = ?${filter}`, params);
  if (statements.length === 0) return;
  await connection.query(
    `INSERT INTO crawl_statement (restaurant_id, page_id, allergen_key, category, statement, scope, detected_by, review_status, reviewed_by, reviewed_at)
     VALUES ?`,
    [statements.map((s) => {
      const decision = decisions.get(key(s));
      return [
        restaurantId, pageId, s.allergen, s.category, s.statement, clip(s.scope, 300) ?? 'unspecified', s.detectedBy,
        decision?.review_status ?? 'pending', decision?.reviewed_by ?? null, decision?.reviewed_at ?? null,
      ];
    })],
  );
}

// ---------- Reading saved results (what the API serves; never crawls) ----------

async function restaurantByPlace(db, placeId) {
  const [[row]] = await db.query(
    `SELECT r.restaurant_id, r.name, r.google_place_id, COALESCE(r.website_override, c.website_url, m.website_url) AS website_url
       FROM restaurants r
       LEFT JOIN restaurant_crawl c ON c.restaurant_id = r.restaurant_id
       LEFT JOIN restaurant_menu m ON m.restaurant_id = r.restaurant_id
      WHERE r.google_place_id = ?`,
    [placeId],
  );
  return row ?? null;
}

const crawlSummary = (c) => (c ? {
  status: c.status,
  websiteUrl: c.website_url,
  startedAt: c.started_at,
  finishedAt: c.finished_at,
  lastSuccessAt: c.last_success_at,
  nextRefreshAt: c.next_refresh_at,
  failedAttempts: c.failed_attempts,
  pagesDiscovered: c.pages_discovered,
  pagesScraped: c.pages_scraped,
  pagesSkipped: c.pages_skipped,
  itemsFound: c.items_found,
  findingsFound: c.findings_found,
  firecrawlCredits: c.firecrawl_credits,
  lastError: c.last_error,
} : null);

// A restaurant's saved allergy information, or null if the restaurant isn't in our database.
//   review:    'approved' (default: only what an admin approved), 'all' (also pending and rejected), or
//              'public' (what users see: approved menu-item findings, and allergy statements that weren't
//              rejected; statements are the restaurant's exact words, so they don't wait for review)
//   allergens: the allergen ids to report (default: all of them)
// "Unknown" findings (nothing said either way) are left out: there is nothing in them to review or show.
// With review 'all', the crawled pages and the full crawl report are included too.
async function allergyInfoForPlace(db, placeId, { review = 'approved', allergens = ITEM_ALLERGENS } = {}) {
  const restaurant = await restaurantByPlace(db, placeId);
  if (!restaurant) return null;
  const id = restaurant.restaurant_id;
  const all = review === 'all';
  const statementFilter = all ? '' : review === 'public' ? "AND s.review_status <> 'rejected'" : "AND s.review_status = 'approved'";
  const [[crawl]] = await db.query('SELECT * FROM restaurant_crawl WHERE restaurant_id = ?', [id]);
  const [findings] = await db.query(
    `SELECT a.finding_id, a.allergen_key, a.status, a.matched_terms, a.evidence_quote, a.reason, a.basis, a.detected_by, a.review_status, a.reviewed_at,
            i.item_id, i.section, i.name, i.description, i.ingredients, i.price, i.dietary_labels, i.allergen_note,
            p.url AS source_url, p.page_type
       FROM crawl_item_allergen a
       JOIN crawl_menu_item i ON i.item_id = a.item_id
       JOIN crawl_page p ON p.page_id = i.page_id
      WHERE a.restaurant_id = ? AND a.allergen_key IN (?) AND a.status <> 'unknown' ${all ? '' : "AND a.review_status = 'approved'"}
      ORDER BY p.page_id, i.sort_order, a.allergen_key`,
    [id, allergens],
  );
  // Statements about these allergens or allergies in general.
  const statementKeys = [...allergens, 'general'];
  const [statements] = await db.query(
    `SELECT s.statement_id, s.allergen_key, s.category, s.statement, s.scope, s.detected_by, s.review_status, s.reviewed_at,
            p.url AS source_url, p.page_type
       FROM crawl_statement s JOIN crawl_page p ON p.page_id = s.page_id
      WHERE s.restaurant_id = ? AND s.allergen_key IN (?) ${statementFilter}
      ORDER BY s.statement_id`,
    [id, statementKeys],
  );
  const [[pending]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM crawl_item_allergen WHERE restaurant_id = ? AND review_status = 'pending' AND status <> 'unknown')
          + (SELECT COUNT(*) FROM crawl_statement WHERE restaurant_id = ? AND review_status = 'pending') AS n`,
    [id, id],
  );
  const info = {
    placeId: restaurant.google_place_id,
    name: restaurant.name,
    websiteUrl: restaurant.website_url,
    allergens,
    crawl: crawlSummary(crawl),
    pendingReview: Number(pending.n),
    items: findings.map((f) => ({
      findingId: f.finding_id,
      itemId: f.item_id,
      section: f.section,
      name: f.name,
      description: f.description,
      ingredients: f.ingredients,
      price: f.price,
      dietaryLabels: f.dietary_labels,
      allergenNote: f.allergen_note,
      allergen: f.allergen_key,
      status: f.status,          // 'contains', 'explicit_free_claim' or 'possible'
      matchedTerms: f.matched_terms,
      evidenceQuote: f.evidence_quote,
      reason: f.reason,
      basis: f.basis,            // 'published' by the restaurant, or 'inferred'
      detectedBy: f.detected_by, // 'keyword_rule', 'ai' or 'both'
      reviewStatus: f.review_status,
      reviewedAt: f.reviewed_at,
      sourceUrl: f.source_url,
      pageType: f.page_type,
    })),
    statements: statements.map((s) => ({
      statementId: s.statement_id,
      allergen: s.allergen_key,
      category: s.category,
      statement: s.statement,
      scope: s.scope,
      detectedBy: s.detected_by,
      reviewStatus: s.review_status,
      reviewedAt: s.reviewed_at,
      sourceUrl: s.source_url,
      pageType: s.page_type,
    })),
  };
  if (all) {
    const [pages] = await db.query(
      `SELECT page_id, url, final_url, found_on, link_text, title, depth, is_external, page_type, format, relevance, status, status_reason,
              http_status, fetched_via, extraction_status, extraction_error, failed_attempts, last_fetched_at, last_changed_at, extracted_at
         FROM crawl_page WHERE restaurant_id = ? ORDER BY relevance DESC, page_id`,
      [id],
    );
    info.pages = pages;
    info.report = crawl?.report ?? null;
  }
  return info;
}

// Runs the keyword rules over menu items already saved, adding a finding for every (item, allergen)
// pair that has none yet. Used when rules for a new allergen are added: no page is fetched and no
// AI is called. Existing findings, and their review decisions, are left alone.
// Returns { items, added } (added counts findings other than "unknown").
async function reclassifySavedItems(db, restaurantId = null) {
  const [items] = await db.query(
    `SELECT i.item_id, i.restaurant_id, i.name, i.description, i.ingredients, i.dietary_labels, i.allergen_note,
            GROUP_CONCAT(a.allergen_key) AS done
       FROM crawl_menu_item i LEFT JOIN crawl_item_allergen a ON a.item_id = i.item_id
      ${restaurantId ? 'WHERE i.restaurant_id = ?' : ''}
      GROUP BY i.item_id, i.restaurant_id, i.name, i.description, i.ingredients, i.dietary_labels, i.allergen_note`,
    restaurantId ? [restaurantId] : [],
  );
  const rows = [];
  for (const item of items) {
    const done = new Set((item.done ?? '').split(',').filter(Boolean));
    const text = { name: item.name, description: item.description, ingredients: item.ingredients, allergenNote: item.allergen_note, labels: item.dietary_labels };
    for (const allergen of ITEM_ALLERGENS.filter((key) => !done.has(key))) {
      const f = classifyItem(allergen, text);
      rows.push([
        item.item_id, item.restaurant_id, allergen, f.status, clip(f.terms.join(', '), 300), clip(f.quote, 1000), clip(f.reason, 500),
        f.basis, f.status === 'unknown' ? 'none' : 'keyword_rule', 'pending',
      ]);
    }
  }
  for (let i = 0; i < rows.length; i += 500) {
    await db.query(
      `INSERT IGNORE INTO crawl_item_allergen
         (item_id, restaurant_id, allergen_key, status, matched_terms, evidence_quote, reason, basis, detected_by, review_status)
       VALUES ?`,
      [rows.slice(i, i + 500)],
    );
  }
  return { items: items.length, added: rows.filter((row) => row[3] !== 'unknown').length };
}

// Restaurants whose saved data is due for a refresh, oldest first, plus ones the menu scraper knows
// a website for that have never been crawled.
async function dueRestaurants(db, limit) {
  const [rows] = await db.query(
    `SELECT r.restaurant_id, r.name, r.google_place_id, COALESCE(r.website_override, c.website_url, m.website_url) AS website_url
       FROM restaurants r
       LEFT JOIN restaurant_crawl c ON c.restaurant_id = r.restaurant_id
       LEFT JOIN restaurant_menu m ON m.restaurant_id = r.restaurant_id
      WHERE COALESCE(r.website_override, c.website_url, m.website_url) IS NOT NULL
        AND (c.restaurant_id IS NULL OR (c.next_refresh_at <= CURRENT_TIMESTAMP AND c.status <> 'running'))
      ORDER BY c.next_refresh_at IS NULL DESC, c.next_refresh_at, r.restaurant_id
      LIMIT ?`,
    [limit],
  );
  return rows;
}

module.exports = {
  beginCrawl, finishCrawl, savedPages, savePage, restaurantByPlace, allergyInfoForPlace, dueRestaurants,
  reclassifySavedItems, ITEM_ALLERGENS,
};
