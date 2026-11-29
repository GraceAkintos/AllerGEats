-- 2026-11-28: remember how each restaurant's menu preparation ended, so admins can find
-- restaurants that need a website set by hand. Already applied to the team database.
--   ready             menu read and analyzed
--   no_website        Google lists no website, or only a delivery app / social media page
--   no_readable_menu  the website was read but no menu text was found on it
--   failed            something else went wrong (it is retried automatically)
ALTER TABLE restaurants
  ADD COLUMN menu_status ENUM('ready', 'no_website', 'no_readable_menu', 'failed') NULL,
  ADD COLUMN menu_status_reason VARCHAR(300) NULL,
  ADD COLUMN menu_checked_at DATETIME NULL,
  ADD INDEX idx_restaurants_menu_status (menu_status);
