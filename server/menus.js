const { analysisForMenu } = require('./menu-analysis');

// A restaurant's menu as saved by the menu scraper (scripts/scrapeMenus.js), or null if it has
// none yet. Shape: { source, websiteUrl, menuUrl, allergyStatement, scrapedAt, items: [...] }.
async function menuForPlace(db, placeId, { includeAnalysis = true } = {}) {
  try {
    const [[menu]] = await db.query(
      `SELECT m.restaurant_id, m.source, m.website_url, m.menu_url, m.allergy_statement, m.scraped_at
         FROM restaurant_menu m JOIN restaurants r ON r.restaurant_id = m.restaurant_id
        WHERE r.google_place_id = ?`,
      [placeId],
    );
    if (!menu) return null;
    const [items] = menu.source === 'scraped'
      ? await db.query(
        'SELECT section, name, description, dietary_labels FROM menu_item WHERE restaurant_id = ? ORDER BY sort_order',
        [menu.restaurant_id],
      )
      : [[]];
    const result = {
      source: menu.source,
      websiteUrl: menu.website_url,
      menuUrl: menu.menu_url,
      allergyStatement: menu.allergy_statement,
      scrapedAt: menu.scraped_at,
      items: items.map((item) => ({
        section: item.section,
        name: item.name,
        description: item.description,
        labels: item.dietary_labels,
      })),
    };
    if (includeAnalysis) {
      const analysis = await analysisForMenu(db, menu.restaurant_id, result, { includeOutdated: true });
      const { ANALYSIS_VERSION } = await import('../shared/menu-analysis.mjs');
      result.analysis = analysis?.version === ANALYSIS_VERSION ? analysis : null;
      // Re-extract strict-validator partial menus once under the restored rules, rather
      // than repeatedly analyzing the smaller subset saved by that validator.
      if (analysis?.version === 'gemini-menu-4' && analysis.partial) result.needsMenuExtraction = true;
    }
    return result;
  } catch (error) {
    if (error.code === 'ER_NO_SUCH_TABLE') return null; // Core menu tables have not been created yet.
    throw error;
  }
}

module.exports = { menuForPlace };
