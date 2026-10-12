-- Removes the PLACEHOLDER restaurant verifications added by placeholder_verifications.sql.
-- Only rows with contact_email 'placeholder@allergeats.test' are touched; real restaurant
-- submissions are left alone.

USE allerg_eats;

-- MySQL Workbench's "safe updates" mode blocks deletes that don't filter on a key; turn it off
-- for these two statements only.
SET SQL_SAFE_UPDATES = 0;

-- Answers first: verified_allergen references restaurant_verification without ON DELETE CASCADE.
DELETE va FROM verified_allergen va
JOIN restaurant_verification rv ON rv.verification_id = va.verification_id
WHERE rv.contact_email = 'placeholder@allergeats.test';

DELETE FROM restaurant_verification WHERE contact_email = 'placeholder@allergeats.test';

SET SQL_SAFE_UPDATES = 1;
