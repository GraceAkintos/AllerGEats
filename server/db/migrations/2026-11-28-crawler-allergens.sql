-- 2026-11-28: the site crawler now checks menu items for all five app allergens (nuts, gluten,
-- lactose, shellfish, vegan) instead of tree nuts only.
-- Already applied to the team database. After running this, run `node scripts/reclassifyCrawl.js`
-- (from server/) to check the saved menu items against the new rules (no pages fetched, no AI).

-- Tree-nut "contains" and "possible" findings are also true for the app's Nuts preference (peanuts
-- and tree nuts), so they're kept under that id, with any review decisions.
UPDATE crawl_item_allergen SET allergen_key = 'nuts'
 WHERE allergen_key = 'tree_nuts' AND status IN ('contains', 'possible');

-- The rest ("unknown", and "tree-nut-free", which doesn't mean free of peanuts) are redone by the
-- new rules in scripts/reclassifyCrawl.js.
DELETE FROM crawl_item_allergen WHERE allergen_key = 'tree_nuts';

UPDATE crawl_statement SET allergen_key = 'nuts' WHERE allergen_key = 'tree_nuts';
