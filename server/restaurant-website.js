// Restaurant websites and menu outcomes.
//   - websiteOverride: a website set in restaurants.website_override (by hand in the database) wins
//     over the one Google Places lists, for both the menu pipeline and the site crawler. Useful when
//     Google has none or the wrong one (The Riksha's Square Online site, for example).
//   - recordMenuOutcome: saves how the menu pipeline finished each restaurant (restaurants.menu_status),
//     so the site crawler doesn't keep asking Google about restaurants with no website.

async function websiteOverride(db, placeId) {
  const [[row]] = await db.query('SELECT website_override FROM restaurants WHERE google_place_id = ?', [placeId]);
  return row?.website_override ?? null;
}

// Turns how the menu queue finished a restaurant into { status, reason } for the restaurants table,
// or null for results that aren't worth recording.
function menuOutcome(queueStatus, error) {
  if (queueStatus === 'ready') return { status: 'ready', reason: null };
  if (queueStatus === 'unavailable') {
    if (error?.reason === 'no_website') return { status: 'no_website', reason: 'Google lists no website.' };
    if (error?.reason === 'unsupported_site') {
      return { status: 'no_website', reason: `Google lists ${error.website ?? 'a website'}, which is a delivery app or social media page.` };
    }
    return { status: 'no_readable_menu', reason: error?.website ? `No menu text found on ${error.website}.` : 'No readable menu found.' };
  }
  if (queueStatus === 'failed' || queueStatus === 'budget_input_too_large') {
    return { status: 'failed', reason: queueStatus === 'budget_input_too_large' ? 'Menu too large to analyze.' : (error?.message ?? 'Menu preparation failed.') };
  }
  return null;
}

// Saves the outcome on the restaurant. A failure doesn't replace "ready": the earlier menu is still there.
async function recordMenuOutcome(db, placeId, queueStatus, error) {
  const outcome = menuOutcome(queueStatus, error);
  if (!outcome) return;
  await db.query(
    `UPDATE restaurants SET menu_status = ?, menu_status_reason = ?, menu_checked_at = ?
      WHERE google_place_id = ? AND NOT (? = 'failed' AND menu_status <=> 'ready')`,
    [outcome.status, outcome.reason?.slice(0, 300) ?? null, new Date(), placeId, outcome.status],
  );
}

module.exports = { websiteOverride, menuOutcome, recordMenuOutcome };
