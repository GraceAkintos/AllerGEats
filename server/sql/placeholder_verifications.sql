-- PLACEHOLDER restaurant verification, so the "verified by restaurant" UI can be seen before any
-- real restaurant has filled in the form. None of this is real restaurant information.
--
-- Restaurant: Civil Kitchen, 107 Park Central Square, Springfield, MO 65806
--   (Google place ID ChIJkRiMh_1iz4cR9MOUpAVVN14)
--
-- Every placeholder row uses contact_email 'placeholder@allergeats.test'.
-- To undo it, run remove_placeholder_verifications.sql (real submissions are left alone).
--
-- is_safe: 1 = safe, 0 = not safe. An allergen with no row (Sesame here) shows as "Not verified".

USE allerg_eats;

INSERT INTO restaurant_verification (google_place_id, contact_name, contact_email, status, reviewed_at)
VALUES ('ChIJkRiMh_1iz4cR9MOUpAVVN14', 'Placeholder data', 'placeholder@allergeats.test', 'approved', NOW());

SET @placeholder_id = LAST_INSERT_ID();

INSERT INTO verified_allergen (verification_id, allergen_id, is_safe, notes)
SELECT @placeholder_id, a.allergen_id, answers.is_safe, answers.notes
FROM (
            SELECT 'Gluten'    AS allergen, 1 AS is_safe, 'Placeholder note: example of "dedicated gluten-free prep area".' AS notes
  UNION ALL SELECT 'Nuts',      0, 'Placeholder note: example of a cross-contact warning.'
  UNION ALL SELECT 'Lactose',   1, NULL
  UNION ALL SELECT 'Shellfish', 1, NULL
  UNION ALL SELECT 'Vegan',     0, NULL
) AS answers
JOIN allergens a ON a.name = answers.allergen;
