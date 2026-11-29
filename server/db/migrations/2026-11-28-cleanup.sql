-- 2026-11-28: database cleanup.
-- Already applied to the team database. Only run this on a database created before this date;
-- a database created from server/db/schema.sql already has these changes.

-- 1. Remove the old allergy-scoring tables. The scoring feature was removed from the app; nothing
--    reads these tables (restaurant_allergen_score was empty, restaurant_allergen_evidence had 2 rows).
DROP TABLE IF EXISTS restaurant_allergen_score;
DROP TABLE IF EXISTS restaurant_allergen_evidence;

-- 2. Remove the 15 hand-entered sample restaurants that have no Google place ID (the app finds
--    restaurants by place ID, so they could never be shown), then require a place ID from now on.
DELETE FROM restaurants WHERE google_place_id IS NULL;
ALTER TABLE restaurants MODIFY google_place_id VARCHAR(255) NOT NULL;

-- 3. Foreign keys, so the database itself prevents rows pointing at deleted users/restaurants.
ALTER TABLE password_reset_tokens
  ADD CONSTRAINT fk_reset_token_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE;
ALTER TABLE crawl_item_allergen
  ADD CONSTRAINT fk_item_allergen_reviewer FOREIGN KEY (reviewed_by) REFERENCES users (user_id) ON DELETE SET NULL;
ALTER TABLE crawl_statement
  ADD CONSTRAINT fk_statement_reviewer FOREIGN KEY (reviewed_by) REFERENCES users (user_id) ON DELETE SET NULL;
ALTER TABLE restaurant_menu_analysis
  ADD CONSTRAINT fk_menu_analysis_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants (restaurant_id) ON DELETE CASCADE;
ALTER TABLE restaurant_menu_sources
  ADD CONSTRAINT fk_menu_sources_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants (restaurant_id) ON DELETE CASCADE;
-- Deleting a verification submission now also deletes its allergen answers (was NO ACTION, which blocked the delete).
ALTER TABLE verified_allergen DROP FOREIGN KEY verified_allergen_ibfk_1;
ALTER TABLE verified_allergen
  ADD CONSTRAINT verified_allergen_ibfk_1 FOREIGN KEY (verification_id) REFERENCES restaurant_verification (verification_id) ON DELETE CASCADE;

-- 4. Required columns the app always fills in (no existing rows had empty values).
ALTER TABLE allergen_report
  MODIFY comment TEXT NOT NULL,
  MODIFY rating TINYINT UNSIGNED NOT NULL,
  MODIFY created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE users MODIFY created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE restaurant_verification
  MODIFY status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  MODIFY submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
