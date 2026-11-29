-- AllerG Eats database schema (MySQL 8.x).
-- Generated from the team database on 2026-11-28 with mysqldump --no-data, then tidied by hand.
--
-- Set up a new database:
--   mysql -u <user> -p -e "CREATE DATABASE allerg_eats CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
--   mysql -u <user> -p allerg_eats < server/db/schema.sql
-- Then fill in DB_* in server/.env and start the server.
--
-- Keep this file up to date: when you change a table, change it here too and add a dated file in
-- server/db/migrations/ with the ALTER statements for existing databases.
--
-- Tables created by the server on startup (CREATE TABLE IF NOT EXISTS in account-schema.js,
-- menu-preparation.js, menu-source-cache.js and gemini-budget.js) are included here as well, so this
-- file alone gives a complete database.

SET FOREIGN_KEY_CHECKS = 0;
CREATE TABLE IF NOT EXISTS `allergen_report` (
  `report_id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `restaurant_id` int NOT NULL,
  `allergen_id` int NOT NULL,
  `comment` text NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `rating` tinyint unsigned NOT NULL,
  PRIMARY KEY (`report_id`),
  KEY `user_id` (`user_id`),
  KEY `allergen_id` (`allergen_id`),
  KEY `idx_report_restaurant_created` (`restaurant_id`,`created_at`,`report_id`),
  CONSTRAINT `allergen_report_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE,
  CONSTRAINT `allergen_report_ibfk_2` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`restaurant_id`) ON DELETE CASCADE,
  CONSTRAINT `allergen_report_ibfk_3` FOREIGN KEY (`allergen_id`) REFERENCES `allergens` (`allergen_id`) ON DELETE CASCADE,
  CONSTRAINT `chk_report_rating` CHECK (((`rating` is null) or (`rating` between 1 and 5)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `allergens` (
  `allergen_id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`allergen_id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `auth_sessions` (
  `token_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` int NOT NULL,
  `expires_at` datetime NOT NULL,
  PRIMARY KEY (`token_hash`),
  KEY `expires_at` (`expires_at`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `auth_sessions_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `crawl_item_allergen` (
  `finding_id` int NOT NULL AUTO_INCREMENT,
  `item_id` int NOT NULL,
  `restaurant_id` int NOT NULL,
  `allergen_key` varchar(100) NOT NULL,
  `status` enum('contains','explicit_free_claim','possible','unknown') NOT NULL,
  `matched_terms` varchar(300) DEFAULT NULL,
  `evidence_quote` varchar(1000) DEFAULT NULL,
  `reason` varchar(500) DEFAULT NULL,
  `basis` enum('published','inferred','none') NOT NULL,
  `detected_by` enum('keyword_rule','ai','both','none') NOT NULL,
  `review_status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `reviewed_by` int DEFAULT NULL,
  `reviewed_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`finding_id`),
  UNIQUE KEY `uq_item_allergen` (`item_id`,`allergen_key`),
  KEY `idx_item_allergen_restaurant` (`restaurant_id`,`allergen_key`,`status`),
  KEY `fk_item_allergen_reviewer` (`reviewed_by`),
  CONSTRAINT `crawl_item_allergen_item` FOREIGN KEY (`item_id`) REFERENCES `crawl_menu_item` (`item_id`) ON DELETE CASCADE,
  CONSTRAINT `crawl_item_allergen_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`restaurant_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_item_allergen_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `crawl_menu_item` (
  `item_id` int NOT NULL AUTO_INCREMENT,
  `restaurant_id` int NOT NULL,
  `page_id` int NOT NULL,
  `section` varchar(150) DEFAULT NULL,
  `name` varchar(200) NOT NULL,
  `description` varchar(1000) DEFAULT NULL,
  `ingredients` varchar(1000) DEFAULT NULL,
  `price` varchar(50) DEFAULT NULL,
  `dietary_labels` varchar(200) DEFAULT NULL,
  `allergen_note` varchar(500) DEFAULT NULL,
  `sort_order` int NOT NULL,
  PRIMARY KEY (`item_id`),
  KEY `idx_crawl_item_restaurant` (`restaurant_id`),
  KEY `idx_crawl_item_page` (`page_id`,`sort_order`),
  CONSTRAINT `crawl_item_page` FOREIGN KEY (`page_id`) REFERENCES `crawl_page` (`page_id`) ON DELETE CASCADE,
  CONSTRAINT `crawl_item_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`restaurant_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `crawl_page` (
  `page_id` int NOT NULL AUTO_INCREMENT,
  `restaurant_id` int NOT NULL,
  `url` varchar(1000) NOT NULL,
  `url_hash` char(64) NOT NULL,
  `final_url` varchar(1000) DEFAULT NULL,
  `found_on` varchar(1000) DEFAULT NULL,
  `link_text` varchar(300) DEFAULT NULL,
  `title` varchar(300) DEFAULT NULL,
  `depth` tinyint unsigned NOT NULL DEFAULT '0',
  `is_external` tinyint(1) NOT NULL DEFAULT '0',
  `page_type` enum('home','menu','allergen','nutrition','dietary','faq','other') NOT NULL DEFAULT 'other',
  `format` enum('html','pdf','image','unknown') NOT NULL DEFAULT 'unknown',
  `relevance` smallint NOT NULL DEFAULT '0',
  `status` enum('scraped','unchanged','skipped','unsupported','failed') NOT NULL,
  `status_reason` varchar(300) DEFAULT NULL,
  `http_status` smallint DEFAULT NULL,
  `fetched_via` enum('fetch','firecrawl') DEFAULT NULL,
  `content_hash` char(64) DEFAULT NULL,
  `content` mediumtext,
  `extraction_status` enum('not_needed','pending','done','failed') NOT NULL DEFAULT 'not_needed',
  `extraction_version` varchar(50) DEFAULT NULL,
  `extraction_error` varchar(500) DEFAULT NULL,
  `failed_attempts` int NOT NULL DEFAULT '0',
  `first_seen_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_seen_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_fetched_at` timestamp NULL DEFAULT NULL,
  `last_changed_at` timestamp NULL DEFAULT NULL,
  `extracted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`page_id`),
  UNIQUE KEY `uq_crawl_page_url` (`restaurant_id`,`url_hash`),
  CONSTRAINT `crawl_page_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`restaurant_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `crawl_statement` (
  `statement_id` int NOT NULL AUTO_INCREMENT,
  `restaurant_id` int NOT NULL,
  `page_id` int NOT NULL,
  `allergen_key` varchar(100) NOT NULL,
  `category` enum('accommodation_available','cannot_accommodate','dedicated_preparation','shared_equipment','staff_procedure','allergen_guide','cross_contact_warning','allergen_warning') NOT NULL,
  `statement` text NOT NULL,
  `scope` varchar(300) NOT NULL,
  `detected_by` enum('keyword_rule','ai') NOT NULL,
  `review_status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `reviewed_by` int DEFAULT NULL,
  `reviewed_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`statement_id`),
  KEY `idx_crawl_statement_restaurant` (`restaurant_id`,`allergen_key`),
  KEY `crawl_statement_page` (`page_id`),
  KEY `fk_statement_reviewer` (`reviewed_by`),
  CONSTRAINT `crawl_statement_page` FOREIGN KEY (`page_id`) REFERENCES `crawl_page` (`page_id`) ON DELETE CASCADE,
  CONSTRAINT `crawl_statement_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`restaurant_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_statement_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `email_verification_tokens` (
  `token_hash` char(64) NOT NULL,
  `user_id` int NOT NULL,
  `email` varchar(150) NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`token_hash`),
  KEY `user_id` (`user_id`),
  KEY `expires_at` (`expires_at`),
  CONSTRAINT `email_verification_tokens_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `gemini_api_budget` (
  `budget_key` varchar(32) NOT NULL,
  `state_json` json NOT NULL,
  PRIMARY KEY (`budget_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `menu_item` (
  `menu_item_id` int NOT NULL AUTO_INCREMENT,
  `restaurant_id` int NOT NULL,
  `section` varchar(100) DEFAULT NULL,
  `name` varchar(200) NOT NULL,
  `description` varchar(1000) DEFAULT NULL,
  `dietary_labels` varchar(100) DEFAULT NULL,
  `sort_order` int NOT NULL,
  PRIMARY KEY (`menu_item_id`),
  KEY `idx_menu_item_restaurant` (`restaurant_id`,`sort_order`),
  CONSTRAINT `menu_item_ibfk_1` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurant_menu` (`restaurant_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `password_reset_tokens` (
  `token_hash` char(64) NOT NULL,
  `user_id` int NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`token_hash`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `fk_reset_token_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `restaurant_crawl` (
  `restaurant_id` int NOT NULL,
  `website_url` varchar(500) DEFAULT NULL,
  `status` enum('running','succeeded','partial','failed') NOT NULL,
  `started_at` timestamp NULL DEFAULT NULL,
  `finished_at` timestamp NULL DEFAULT NULL,
  `last_success_at` timestamp NULL DEFAULT NULL,
  `next_refresh_at` timestamp NULL DEFAULT NULL,
  `failed_attempts` int NOT NULL DEFAULT '0',
  `pages_discovered` int NOT NULL DEFAULT '0',
  `pages_scraped` int NOT NULL DEFAULT '0',
  `pages_skipped` int NOT NULL DEFAULT '0',
  `items_found` int NOT NULL DEFAULT '0',
  `findings_found` int NOT NULL DEFAULT '0',
  `firecrawl_credits` int NOT NULL DEFAULT '0',
  `last_error` text,
  `report` json DEFAULT NULL,
  PRIMARY KEY (`restaurant_id`),
  CONSTRAINT `restaurant_crawl_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`restaurant_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `restaurant_menu` (
  `restaurant_id` int NOT NULL,
  `website_url` varchar(500) DEFAULT NULL,
  `menu_url` varchar(500) DEFAULT NULL,
  `source` enum('scraped','link','none') NOT NULL,
  `allergy_statement` varchar(1000) DEFAULT NULL,
  `content_hash` char(64) DEFAULT NULL,
  `scraped_at` timestamp NULL DEFAULT NULL,
  `checked_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`restaurant_id`),
  CONSTRAINT `restaurant_menu_ibfk_1` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`restaurant_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `restaurant_menu_analysis` (
  `restaurant_id` int NOT NULL,
  `content_hash` char(64) NOT NULL,
  `result_json` json NOT NULL,
  `analyzed_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`restaurant_id`),
  CONSTRAINT `fk_menu_analysis_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`restaurant_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `restaurant_menu_sources` (
  `restaurant_id` int NOT NULL,
  `source_json` json NOT NULL,
  `collected_at` datetime NOT NULL,
  PRIMARY KEY (`restaurant_id`),
  CONSTRAINT `fk_menu_sources_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`restaurant_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `restaurant_verification` (
  `verification_id` int NOT NULL AUTO_INCREMENT,
  `google_place_id` varchar(255) NOT NULL,
  `contact_name` varchar(100) DEFAULT NULL,
  `contact_email` varchar(255) NOT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `submitted_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `reviewed_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`verification_id`),
  UNIQUE KEY `google_place_id` (`google_place_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `restaurants` (
  `restaurant_id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `google_place_id` varchar(255) NOT NULL,
  `website_override` varchar(500) DEFAULT NULL,
  `website_override_at` datetime DEFAULT NULL,
  `menu_status` enum('ready','no_website','no_readable_menu','failed') DEFAULT NULL,
  `menu_status_reason` varchar(300) DEFAULT NULL,
  `menu_checked_at` datetime DEFAULT NULL,
  PRIMARY KEY (`restaurant_id`),
  UNIQUE KEY `google_place_id` (`google_place_id`),
  KEY `idx_restaurants_menu_status` (`menu_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_favorites` (
  `user_id` int NOT NULL,
  `google_place_id` varchar(255) NOT NULL,
  `snapshot` json NOT NULL,
  `saved_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`,`google_place_id`),
  CONSTRAINT `user_favorites_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `user_id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `preferences` varchar(300) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `user_role` tinyint NOT NULL DEFAULT '0',
  `email_verified_at` datetime DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `users_email_unique` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `verified_allergen` (
  `verification_id` int NOT NULL,
  `allergen_id` int NOT NULL,
  `is_safe` tinyint(1) NOT NULL,
  `notes` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`verification_id`,`allergen_id`),
  KEY `allergen_id` (`allergen_id`),
  CONSTRAINT `verified_allergen_ibfk_1` FOREIGN KEY (`verification_id`) REFERENCES `restaurant_verification` (`verification_id`) ON DELETE CASCADE,
  CONSTRAINT `verified_allergen_ibfk_2` FOREIGN KEY (`allergen_id`) REFERENCES `allergens` (`allergen_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- The supported allergies/dietary preferences. The app reads these from the database; the ids are
-- referenced by reviews and verification answers, so keep them stable.
INSERT IGNORE INTO `allergens` (`allergen_id`, `name`) VALUES
  (1, 'Gluten'),
  (3, 'Lactose'),
  (4, 'Nuts'),
  (5, 'Vegan'),
  (7, 'Shellfish');

-- The shared Gemini request budget starts empty (gemini-budget.js also creates this row if missing).
INSERT IGNORE INTO `gemini_api_budget` (`budget_key`, `state_json`) VALUES ('shared-project', '{"events": [], "blockedUntil": 0}');

SET FOREIGN_KEY_CHECKS = 1;
