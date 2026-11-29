// Google identifies the restaurant; Firecrawl reads its official site and linked menus.
const firecrawl = require('./crawler/firecrawl');
const links = require('./crawler/links');
const reader = require('./crawler/fetcher');
const { GOOGLE_KEY, ORDERING_SITES, SOCIAL_SITES, host } = require('./scripts/scrapeMenus');

async function restaurantWebsite(placeId, fetchImpl = fetch) {
  if (!GOOGLE_KEY) throw new Error('Google Places website lookup is not configured.');
  const response = await fetchImpl(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: { 'X-Goog-Api-Key': GOOGLE_KEY, 'X-Goog-FieldMask': 'websiteUri' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Google Places website lookup failed (${response.status}).`);
  return (await response.json()).websiteUri ?? null;
}

const unavailable = () => Object.assign(new Error('No readable menu found on the restaurant website.'), { code: 'MENU_UNAVAILABLE' });

async function collectRestaurantSources(website, previous, {
  scrape = firecrawl.scrape, fetchPage = reader.fetchPage, pdfText = reader.pdfText, onPageError = () => {},
} = {}) {
  const url = links.normalizeUrl(website);
  if (!url || ORDERING_SITES.test(host(url)) || SOCIAL_SITES.test(host(url))) throw unavailable();
  const pages = new Map();
  const plainPages = new Map();
  const plain = async (target) => {
    if (!plainPages.has(target)) {
      try { plainPages.set(target, await fetchPage(target)); }
      catch { plainPages.set(target, null); }
    }
    return plainPages.get(target);
  };
  const read = async (target) => {
    if (!pages.has(target)) {
      let page;
      let failure;
      try { page = await scrape({ url: target, formats: ['markdown', 'links'], onlyMainContent: true, timeout: 60000 }); }
      catch (error) { failure = error; }
      let markdown = typeof page?.markdown === 'string' ? page.markdown : '';
      if (markdown.trim().length < 50 && /\.pdf(?:$|[?#])/i.test(target)) {
        const file = await plain(target);
        if (file?.ok && file.kind === 'pdf') {
          try { markdown = (await pdfText(file.bytes))?.text ?? ''; } catch { /* Keep any readable Firecrawl text. */ }
        }
      }
      if (failure && markdown.trim().length < 50) throw failure;
      if (markdown.length > 120000) throw new Error('Menu page is too large for automatic preparation.');
      pages.set(target, { ...page, markdown });
    }
    return pages.get(target);
  };
  const candidates = new Map();
  const addLinks = (found, pdfOnly = false) => {
    for (const link of found) {
      if (!link.url || link.url === url) continue;
      const scored = { ...link, ...links.scoreLink(link, host(url)) };
      if (scored.skip || scored.score < 35 || scored.format === 'image' ||
          (pdfOnly && scored.type === 'menu' && scored.format !== 'pdf')) continue;
      if (!candidates.has(scored.url) || candidates.get(scored.url).score < scored.score) candidates.set(scored.url, scored);
    }
  };
  const discover = async (target, page, pdfOnly = false) => {
    if (/\.pdf(?:$|[?#])/i.test(target)) return;
    addLinks([
      ...links.extractMarkdownLinks(page.markdown, target),
      ...(page.links ?? []).map((href) => ({ url: links.normalizeUrl(href, target), text: '' })),
    ], pdfOnly);
    // Main-content extraction may omit navigation and embedded PDF links.
    if (![...candidates.values()].some((link) => link.type === 'menu' && link.format === 'pdf' && link.score >= 75 && !pages.has(link.url))) {
      const html = await plain(target);
      if (html?.ok && html.kind === 'html') addLinks(links.extractLinks(html.html, html.finalUrl ?? target), pdfOnly);
    }
  };
  const home = await read(url);
  await discover(url, home);
  if (previous?.menuUrl && previous.menuUrl !== url) addLinks([{ url: links.normalizeUrl(previous.menuUrl), text: 'Food menu' }]);
  const targets = [];
  while (targets.length < 2) {
    const target = [...candidates.values()].filter((link) => link.type === 'menu' && !pages.has(link.url) && !targets.includes(link.url))
      .sort((a, b) => b.score - a.score)[0];
    if (!target) break;
    targets.push(target.url);
    try {
      const page = await read(target.url);
      // A menu landing page may contain the actual PDF. Follow PDFs only, not another HTML level.
      if (target.format === 'html' && targets.length < 2) await discover(target.url, page, true);
    } catch (error) { onPageError(error, target.url); }
  }
  const allergy = [...candidates.values()].filter((link) => link.type === 'allergen' && !pages.has(link.url))
    .sort((a, b) => b.score - a.score)[0];
  if (allergy) {
    try { await read(allergy.url); }
    catch (error) { onPageError(error, allergy.url); }
  }
  const readable = [...pages].filter(([, page]) => page.markdown.trim().length >= 50);
  if (!readable.length) throw unavailable();
  const readableTarget = (target) => pages.get(target)?.markdown.trim().length >= 50;
  return { websiteUrl: url, menuUrl: targets.find((target) => /\.pdf(?:$|[?#])/i.test(target) && readableTarget(target)) ?? targets.find(readableTarget) ?? url,
    pages: readable.map(([sourceUrl, page]) => ({ url: sourceUrl, markdown: page.markdown })),
    discoveryVersion: 1,
    scrapedAt: new Date(Math.floor(Date.now() / 1000) * 1000).toISOString(),
  };
}

module.exports = { collectRestaurantSources, restaurantWebsite };
