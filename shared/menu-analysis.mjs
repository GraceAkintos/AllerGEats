// Shared by the API and preference filter. A copied menu is evidence, not a safety guarantee.
export const ANALYSIS_VERSION = 'gemini-menu-3';
export const MENU_MAX_AGE_DAYS = 30;
export const ANALYSIS_MAX_AGE_DAYS = MENU_MAX_AGE_DAYS;

// Menu freshness is independent of AI analysis freshness. Reuse recent, readable collected
// items when only analysis is missing, expired or from an older validator version.
export function hasUsableSavedMenu(menu, now = Date.now()) {
  const collected = new Date(menu?.scrapedAt).getTime();
  return !menu?.needsMenuExtraction && menu?.source === 'scraped' && Number.isFinite(collected) && collected > 0 && collected <= now &&
    now - collected < MENU_MAX_AGE_DAYS * 864e5 &&
    Array.isArray(menu.items) && menu.items.length > 0 && menu.items.length <= 250 &&
    menu.items.every((item) => typeof item?.name === 'string' && item.name.trim().length > 0 &&
      ['section', 'description', 'labels'].every((key) => item[key] == null || typeof item[key] === 'string'));
}

export function isAnalysisFresh(menu, now = Date.now()) {
  const analysis = menu?.analysis;
  const collected = new Date(menu?.scrapedAt).getTime();
  const analyzed = new Date(analysis?.analyzedAt).getTime();
  return analysis?.validationStatus === 'validated' && analysis.version === ANALYSIS_VERSION &&
    Number.isFinite(collected) && collected > 0 && collected <= now &&
    Number.isFinite(analyzed) && analyzed > 0 && analyzed <= now &&
    now - collected < MENU_MAX_AGE_DAYS * 864e5 && now - analyzed < ANALYSIS_MAX_AGE_DAYS * 864e5;
}

// All selected preferences must have explicit claims on the SAME dish.
export function supportedDishCount(menu, preferences, concernPreferences = preferences) {
  if (!preferences.length || !isAnalysisFresh(menu)) return 0;
  return menu.analysis.items.filter((item) => preferences.every((id) =>
    item.findings.some((finding) => finding.preference === id && finding.status === 'explicit_free_claim') &&
    !item.findings.some((finding) => finding.preference === id && ['contains', 'possible'].includes(finding.status)),
  ) && !item.findings.some((finding) => concernPreferences.includes(finding.preference) &&
    ['contains', 'possible'].includes(finding.status))).length;
}
