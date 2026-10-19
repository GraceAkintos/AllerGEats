-- Menus collected by the menu scraper (server/scripts/scrapeMenus.js, using Firecrawl).
-- Run once in MySQL Workbench before running the scraper.
--
-- A scraped menu is a copy of what the restaurant's website showed on scraped_at. It can go out of
-- date, so the app always shows that date and a link to the live menu, and stops showing the copy
-- once it's too old. Menu text is only used for "mentions" warnings, never to call a dish safe.
-- Prices aren't kept: they change most often and don't matter for allergies.

USE allerg_eats;

-- One row per restaurant the scraper has looked at.
CREATE TABLE restaurant_menu (
  restaurant_id     INT NOT NULL PRIMARY KEY,
  website_url       VARCHAR(500) NULL,     -- the restaurant's website (from Google)
  menu_url          VARCHAR(500) NULL,     -- where the live menu is: a page, a PDF, or an ordering site
  -- scraped: dishes are in menu_item. link: the menu can only be viewed at menu_url (e.g. DoorDash,
  -- Toast, or a page we couldn't read). none: no menu found online.
  source            ENUM('scraped', 'link', 'none') NOT NULL,
  allergy_statement VARCHAR(1000) NULL,    -- allergy/cross-contact wording printed on the menu, verbatim
  content_hash      CHAR(64) NULL,         -- fingerprint of the menu page, to skip re-reading unchanged menus
  scraped_at        TIMESTAMP NULL,        -- when the dishes were last read
  checked_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(restaurant_id) ON DELETE CASCADE
);

-- One row per dish on a scraped menu.
CREATE TABLE menu_item (
  menu_item_id   INT AUTO_INCREMENT PRIMARY KEY,
  restaurant_id  INT NOT NULL,
  section        VARCHAR(100) NULL,        -- the menu heading, e.g. "Starters"
  name           VARCHAR(200) NOT NULL,
  description    VARCHAR(1000) NULL,
  dietary_labels VARCHAR(100) NULL,        -- labels printed on the menu, e.g. "GF, V"
  sort_order     INT NOT NULL,             -- keeps the menu's own order
  KEY idx_menu_item_restaurant (restaurant_id, sort_order),
  FOREIGN KEY (restaurant_id) REFERENCES restaurant_menu(restaurant_id) ON DELETE CASCADE
);
