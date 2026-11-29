-- 2026-11-28: admins can set a restaurant's website when Google Places lists none (or the wrong
-- one). The menu pipeline and site crawler use it instead of Google's. Already applied to the team database.
ALTER TABLE restaurants
  ADD COLUMN website_override VARCHAR(500) NULL,
  ADD COLUMN website_override_at DATETIME NULL;
