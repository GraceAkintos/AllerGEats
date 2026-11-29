// Google identifies the restaurant; Firecrawl reads its official site and linked menus.
const firecrawl = require('./crawler/firecrawl');
const links = require('./crawler/links');
const reader = require('./crawler/fetcher');
const { transcribeMenuMedia } = require('./menu-image-fallback');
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

// `reason` says why (saved on the restaurant for admins): 'unsupported_site' for a delivery app or
// social media page, 'no_readable_menu' when the website had no menu text. `website` is what was tried.
const unavailable = (reason = 'no_readable_menu', website = null) => Object.assign(
  new Error(reason === 'unsupported_site' ? 'The listed website is a delivery app or social media page, which is not read.' : 'No readable menu found on the restaurant website.'),
  { code: 'MENU_UNAVAILABLE', reason, website },
);
const DEFERRED = new Set(['GEMINI_BUDGET_PAUSED', 'GEMINI_BUDGET_CONFIG_REQUIRED']);
const MIN_IMAGE_BYTES = 30 * 1024; // smaller files are icons and logos, not menus

async function collectRestaurantSources(website, previous, {
  scrape = firecrawl.scrape, fetchPage = reader.fetchPage, pdfText = reader.pdfText, onPageError = () => {},
  transcribe = transcribeMenuMedia, onProgress = () => {},
} = {}) {
  const url = links.normalizeUrl(website);
  if (!url || ORDERING_SITES.test(host(url)) || SOCIAL_SITES.test(host(url))) throw unavailable('unsupported_site', url ?? website);
  const pages = new Map();
  const plainPages = new Map();
  // Menu files Firecrawl could not read: scanned PDFs (bytes kept) and image links (fetched later).
  const scannedPdfs = new Map();
  const images = new Map();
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
      if (markdown.trim().length < 50) {
        // Check what the file really is: PDFs and images are often served without a file extension.
        const file = await plain(target);
        if (file?.ok && file.kind === 'pdf') {
          let extracted = null;
          try { extracted = await pdfText(file.bytes); } catch { /* Keep any readable Firecrawl text. */ }
          if (extracted?.text?.trim().length >= 50) markdown = extracted.text;
          else scannedPdfs.set(target, { url: target, mimeType: 'application/pdf', bytes: file.bytes, pages: extracted?.pages });
        } else if (file?.ok && file.kind === 'image') {
          images.set(target, { url: target, score: 100 });
        }
      }
      if (failure && markdown.trim().length < 50) throw failure;
      if (markdown.length > 120000) throw new Error('Menu page is too large for automatic preparation.');
      pages.set(target, { ...page, markdown });
    }
    return pages.get(target);
  };
  const candidates = new Map();
  const addLinks = (found, pdfOnly = false, onMenuPage = false) => {
    for (const link of found) {
      if (!link.url || link.url === url) continue;
      const scored = { ...link, ...links.scoreLink(link, host(url)) };
      if (link.kind === 'image' || links.fileType(link.url) === 'image') {
        // A picture named or captioned "menu", or any picture on a menu page (often hosted on an
        // image CDN, which scoreLink treats as an external site), may be the menu itself.
        const score = !scored.skip && scored.type === 'menu' ? scored.score : onMenuPage ? 20 : 0;
        if (score >= 20 && (images.get(link.url)?.score ?? -1) < score) images.set(link.url, { url: link.url, score });
        continue;
      }
      if (scored.skip || scored.score < 35 || (pdfOnly && scored.type === 'menu' && scored.format !== 'pdf')) continue;
      if (!candidates.has(scored.url) || candidates.get(scored.url).score < scored.score) candidates.set(scored.url, scored);
    }
  };
  const discover = async (target, page, pdfOnly = false, onMenuPage = false) => {
    if (/\.pdf(?:$|[?#])/i.test(target)) return;
    addLinks([
      ...links.extractMarkdownLinks(page.markdown, target),
      ...(page.links ?? []).map((href) => ({ url: links.normalizeUrl(href, target), text: '' })),
    ], pdfOnly, onMenuPage);
    // Main-content extraction may omit navigation and embedded PDF links.
    if (![...candidates.values()].some((link) => link.type === 'menu' && link.format === 'pdf' && link.score >= 75 && !pages.has(link.url))) {
      const html = await plain(target);
      if (html?.ok && html.kind === 'html') addLinks(links.extractLinks(html.html, html.finalUrl ?? target), pdfOnly, onMenuPage);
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
      // Its pictures are collected too, in case the menu is a photo.
      if (target.format === 'html') await discover(target.url, page, true, true);
    } catch (error) { onPageError(error, target.url); }
  }
  const allergy = [...candidates.values()].filter((link) => link.type === 'allergen' && !pages.has(link.url))
    .sort((a, b) => b.score - a.score)[0];
  if (allergy) {
    try { await read(allergy.url); }
    catch (error) { onPageError(error, allergy.url); }
  }
  const readable = [...pages].filter(([, page]) => page.markdown.trim().length >= 50)
    .map(([sourceUrl, page]) => ({ url: sourceUrl, markdown: page.markdown }));
  // Fallback: no collected text looks like a menu (no prices or dishes), but menu photos or
  // scanned PDFs were found. Gemini transcribes them into text the normal pipeline can verify.
  if (!readable.some((page) => links.pageSignals({ text: page.markdown }).looksLikeMenu) && (scannedPdfs.size || images.size)) {
    try {
      const media = await menuMedia(scannedPdfs, images, fetchPage);
      if (media.length) {
        const transcribed = await transcribe(media, { onProgress });
        // The source cache holds at most four pages; transcribed menus come first.
        if (transcribed.length) readable.splice(0, readable.length, ...[...transcribed, ...readable].slice(0, 4));
      }
    } catch (error) {
      // Quota pauses must reach the queue so the restaurant is retried later.
      if (DEFERRED.has(error.code)) throw error;
      onPageError(error, 'menu image transcription');
    }
  }
  if (!readable.length) throw unavailable('no_readable_menu', url);
  const readableTarget = (target) => readable.some((page) => page.url === target);
  const fromImage = readable.some((page) => page.origin === 'image');
  return { websiteUrl: url,
    menuUrl: targets.find((target) => /\.pdf(?:$|[?#])/i.test(target) && readableTarget(target)) ?? targets.find(readableTarget) ??
      readable.find((page) => page.origin === 'image')?.url ?? url,
    pages: readable,
    ...(fromImage ? { sourceKind: 'image' } : {}),
    discoveryVersion: 1,
    scrapedAt: new Date(Math.floor(Date.now() / 1000) * 1000).toISOString(),
  };
}

// Up to four menu files for transcription: scanned PDFs first, then images. Of the eight
// best-scored images, the largest are kept: menu photos are big, logos and icons are small.
async function menuMedia(scannedPdfs, images, fetchPage) {
  const ranked = [...images.values()].sort((a, b) => b.score - a.score).slice(0, 8);
  const downloaded = [];
  for (const image of ranked) {
    const file = await fetchPage(image.url, { keepImages: true });
    if (file?.ok && file.kind === 'image' && file.bytes?.length >= MIN_IMAGE_BYTES) {
      downloaded.push({ url: image.url, mimeType: file.mimeType, bytes: file.bytes, score: image.score });
    }
  }
  downloaded.sort((a, b) => b.score - a.score || b.bytes.length - a.bytes.length);
  return [...scannedPdfs.values(), ...downloaded.map(({ score, ...file }) => file)].slice(0, 4);
}

module.exports = { collectRestaurantSources, restaurantWebsite };
