async function hasUsableMenuSources(source, now = Date.now()) {
  const { MENU_MAX_AGE_DAYS } = await import('../shared/menu-analysis.mjs');
  const collected = new Date(source?.scrapedAt).getTime();
  const homepageOnly = source?.menuUrl === source?.websiteUrl && Array.isArray(source?.pages) &&
    source.pages.every((page) => page?.url === source.websiteUrl);
  // Old homepage-only collections never checked HTML navigation. Retry them now;
  // newly checked homepage-only text gets a short cache rather than 30 days.
  if (homepageOnly && (source.discoveryVersion !== 1 || now - collected >= 15 * 60000)) return false;
  return Number.isFinite(collected) && collected > 0 && collected <= now && now - collected < MENU_MAX_AGE_DAYS * 864e5 &&
    Array.isArray(source.pages) && source.pages.length > 0 && source.pages.length <= 4 &&
    source.pages.every((page) => typeof page?.url === 'string' && typeof page.markdown === 'string' && page.markdown.length <= 120000) &&
    source.pages.some((page) => page.markdown.trim().length >= 50) &&
    typeof source.websiteUrl === 'string' && typeof source.menuUrl === 'string';
}

// Persist only the text and source URLs needed for Gemini, not the full Firecrawl response.
function createMenuSourceCache(db, { now = Date.now } = {}) {
  let setup;
  async function ensure() {
    if (!setup) setup = db.query(`CREATE TABLE IF NOT EXISTS restaurant_menu_sources (
      restaurant_id INT PRIMARY KEY, source_json JSON NOT NULL,
      collected_at DATETIME NOT NULL,
      CONSTRAINT fk_menu_sources_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants (restaurant_id) ON DELETE CASCADE)`).catch((error) => { setup = null; throw error; });
    await setup;
  }
  return {
    ensure,
    read: async (restaurantId) => {
      await ensure();
      const [[row]] = await db.query('SELECT source_json FROM restaurant_menu_sources WHERE restaurant_id = ?', [restaurantId]);
      if (!row) return null;
      let source;
      try { source = typeof row.source_json === 'string' ? JSON.parse(row.source_json) : row.source_json; }
      catch { return null; }
      return await hasUsableMenuSources(source, now()) ? source : null;
    },
    write: async (restaurantId, source) => {
      await ensure();
      const { websiteUrl, menuUrl, scrapedAt, pages, discoveryVersion, sourceKind } = source;
      await db.query(`INSERT INTO restaurant_menu_sources (restaurant_id, source_json, collected_at)
        VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE source_json = VALUES(source_json), collected_at = VALUES(collected_at)`,
      [restaurantId, JSON.stringify({ websiteUrl, menuUrl, scrapedAt, pages, discoveryVersion, ...(sourceKind ? { sourceKind } : {}) }), new Date(scrapedAt)]);
    },
  };
}

module.exports = { createMenuSourceCache, hasUsableMenuSources };
