// Checks the menu items the site crawler already saved against the current keyword rules, adding
// findings for any allergen an item hasn't been checked for yet. No pages are fetched and no AI is
// called, so it costs nothing. Findings already saved (and their review decisions) are kept.
// Usage (from server/): node scripts/reclassifyCrawl.js
require('dotenv').config({ quiet: true });
const db = require('../db');
const store = require('../crawler/store');

store.reclassifySavedItems(db)
  .then(({ items, added }) => {
    console.log(`Checked ${items} saved menu items for ${store.ITEM_ALLERGENS.join(', ')}: ${added} new findings to review.`);
    process.exit(0);
  })
  .catch((error) => {
    console.error('Reclassify failed:', error.code || '', error.message);
    process.exit(1);
  });
