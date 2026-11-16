// The site crawler: explores a restaurant's own website for menu, ingredient and allergy pages,
// extracts what they say, and saves it with the exact URL it came from.
//
// How one crawl goes:
//   1. Discover. Start at the website Google Places gives, read pages with plain web requests
//      (free), pull out their links and follow the promising ones (links.js decides), up to 2 links
//      deep. Pages built with JavaScript are rendered with Firecrawl (1 credit, at most 2 a crawl).
//   2. Choose. Judge every page read by its content and pick the few most worth AI extraction.
//      Pages whose content hasn't changed since the last crawl keep their saved results.
//   3. Extract. Firecrawl's AI turns each chosen page into menu items and allergy statements
//      (about 5 credits a page); extract.js checks every one against the page text.
//   4. Save, one page at a time, and record how the crawl went in restaurant_crawl.
//
// Limits per restaurant (override with the environment variables named below):
const { createHash } = require('node:crypto');
const { host, ORDERING_SITES, SOCIAL_SITES, CREDIT_RESERVE, GOOGLE_KEY } = require('../scripts/scrapeMenus');
const firecrawl = require('./firecrawl');
const { listAllergens } = require('../allergens');
const links = require('./links');
const { fetchPage, loadRobots, sitemapUrls, pdfText } = require('./fetcher');
const { EXTRACTION_VERSION, buildExtraction, extractPage, checkExtraction, ruleStatements, tight } = require('./extract');
const store = require('./store');

const setting = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
const LIMITS = {
  maxDepth: 2,                                            // links followed from the home page
  maxPages: setting('CRAWL_MAX_PAGES', 12),               // pages read per restaurant (free requests)
  maxExtractPages: setting('CRAWL_MAX_EXTRACT_PAGES', 4), // pages sent to AI extraction (~5 credits each)
  maxCredits: setting('CRAWL_MAX_CREDITS', 25),           // Firecrawl credits per restaurant
  maxSeconds: setting('CRAWL_MAX_SECONDS', 300),
  refreshDays: setting('CRAWL_REFRESH_DAYS', 30),         // how long saved results count as fresh
  maxRenders: 2,                                          // JavaScript pages rendered with Firecrawl
  maxExploratory: 3,                                      // unlabeled pages read to judge by content
  maxImages: 6,
  maxPageFailures: 3,                                     // after this many failures a page rests…
  retryFailedPageDays: 7,                                 // …this long before it is tried again
};
const FOLLOW_SCORE = 35;   // links scoring at least this are followed
const THIN_TEXT = 500;     // less readable text than this: the page is probably built by JavaScript
const RELEVANT_FILE = /menu|allerg|nutrition|ingredient|gluten|dietary/i;

const sha = (text) => createHash('sha256').update(text).digest('hex');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Crawls one restaurant: { restaurantId, name, placeId, website }. Options:
//   dryRun      don't write anything to the database (the report then includes what was found)
//   force       extract pages again even if their content is unchanged
//   noFirecrawl spend no Firecrawl credits: discovery and keyword rules only
//   limits      overrides for LIMITS;  log  a function for progress lines
// Returns the crawl report. Throws only if a crawl of the restaurant is already running.
async function crawlRestaurant(db, restaurant, options = {}) {
  const limits = { ...LIMITS, ...options.limits };
  const log = options.log ?? (() => {});
  const save = !options.dryRun;
  const startedAt = Date.now();
  const website = links.normalizeUrl(restaurant.website ?? '');
  const report = {
    restaurant: restaurant.name, placeId: restaurant.placeId, website, status: 'failed', error: null,
    pagesDiscovered: 0, pagesScraped: 0, pagesExtracted: 0, pagesUnchanged: 0, pagesSkipped: 0,
    items: 0, itemStatuses: { contains: 0, explicit_free_claim: 0, possible: 0, unknown: 0 }, statements: 0, findings: 0,
    skipped: [], unsupported: [], errors: [], linksIgnored: {}, dropped: [], missed: [],
    credits: { used: 0, measured: null, calls: [] }, seconds: 0, pages: [],
  };

  if (save && !(await store.beginCrawl(db, restaurant.restaurantId, website))) {
    throw Object.assign(new Error('A crawl of this restaurant is already running.'), { code: 'CRAWL_RUNNING' });
  }
  let pages = [];
  try {
    const balance = options.noFirecrawl ? null : await firecrawl.remainingCredits();
    const outcome = await explore({ db, restaurant, website, options, limits, log, report, startedAt, balance });
    pages = outcome.pages;
    report.status = outcome.status;
    report.error = outcome.error ?? null;
    report.limitReached = outcome.limitHit ?? null;
    if (save) for (const page of pages) await store.savePage(db, restaurant.restaurantId, page);
    if (balance != null && report.credits.calls.length > 0) {
      const after = await firecrawl.remainingCredits();
      if (after != null) report.credits.measured = balance - after;
    }
  } catch (error) {
    report.status = 'failed';
    report.error = error.sqlMessage ?? error.message;
    report.errors.push({ url: website, error: report.error });
  }
  summarize(report, pages, startedAt);
  if (save) await store.finishCrawl(db, restaurant.restaurantId, { status: report.status, error: report.error, report, refreshDays: limits.refreshDays, startedAt });
  if (options.dryRun) report.found = pages.filter((p) => p.items || p.statements?.length).map((p) => ({ url: p.url, items: p.items ?? [], statements: p.statements ?? [] }));
  return report;
}

function summarize(report, pages, startedAt) {
  const read = pages.filter((p) => p.wasRead);
  report.pagesDiscovered = pages.length;
  report.pagesScraped = read.length;
  report.pagesExtracted = pages.filter((p) => p.items).length;
  report.pagesUnchanged = pages.filter((p) => p.status === 'unchanged').length;
  report.pagesSkipped = pages.filter((p) => p.status === 'skipped').length;
  report.skipped = pages.filter((p) => p.status === 'skipped').map((p) => ({ url: p.url, reason: p.reason }));
  report.unsupported = pages.filter((p) => p.status === 'unsupported').map((p) => ({ url: p.url, reason: p.reason }));
  for (const page of pages) {
    for (const item of page.items ?? []) {
      report.items += 1;
      for (const finding of item.findings) report.itemStatuses[finding.status] += 1;
    }
    report.statements += page.statements?.length ?? 0;
  }
  report.findings = report.itemStatuses.contains + report.itemStatuses.explicit_free_claim + report.itemStatuses.possible + report.statements;
  report.pages = pages.map((p) => ({
    url: p.url, type: p.type, format: p.format, depth: p.depth, relevance: Math.round(p.relevance ?? 0), status: p.status, reason: p.reason ?? null,
    readWith: p.via ?? null, extraction: p.extractionStatus, items: p.items?.length ?? null, statements: p.statements?.length ?? null,
  }));
  report.dropped = report.dropped.slice(0, 60);
  report.missed = report.missed.slice(0, 40);
  report.seconds = Math.round((Date.now() - startedAt) / 1000);
}

async function explore({ db, restaurant, website, options, limits, log, report, startedAt, balance }) {
  if (!website) return { status: 'failed', error: 'No website is known for this restaurant.', pages: [] };
  let siteHost = host(website);
  if (SOCIAL_SITES.test(siteHost)) return { status: 'failed', error: `The website on Google is a social media page (${siteHost}), which is not crawled.`, pages: [] };
  if (ORDERING_SITES.test(siteHost)) return { status: 'failed', error: `The website on Google is an online ordering platform (${siteHost}), which is not crawled.`, pages: [] };

  const saved = await store.savedPages(db, restaurant.restaurantId).catch((error) => {
    if (options.dryRun && error.code === 'ER_NO_SUCH_TABLE') return new Map(); // dry run before the migration
    throw error;
  });
  const timeLeft = () => Date.now() - startedAt < limits.maxSeconds * 1000;
  const charge = (credits, what, url) => {
    report.credits.used += credits;
    report.credits.calls.push({ what, url, credits });
  };
  const canSpend = (credits) => !options.noFirecrawl
    && report.credits.used + credits <= limits.maxCredits
    && (balance == null || balance - report.credits.used - credits >= CREDIT_RESERVE);
  let limitHit = null;

  // ---------- 1. Discover ----------
  const pages = [];             // every page worth recording, in the order met
  const candidates = new Map(); // urlKey -> link waiting to be read
  const seen = new Set();       // urlKeys already decided (read, queued or ignored)
  const robots = new Map();
  const mayFetch = async (url) => {
    const { origin, pathname, search } = new URL(url);
    if (!robots.has(origin)) robots.set(origin, await loadRobots(origin));
    return robots.get(origin)(pathname + search);
  };
  const ignore = (reason) => { report.linksIgnored[reason] = (report.linksIgnored[reason] ?? 0) + 1; };
  const record = (link, fields) => {
    const page = {
      url: link.url, hash: links.urlHash(link.url), foundOn: link.foundOn ?? null, linkText: link.text || null, depth: link.depth ?? 0,
      external: !!link.external, type: link.type ?? 'other', format: link.format ?? 'unknown', relevance: link.score ?? 0,
      extractionStatus: 'not_needed', failedAttempts: saved.get(links.urlHash(link.url))?.failed_attempts ?? 0, ...fields,
    };
    pages.push(page);
    return page;
  };
  let images = 0;
  const imagesSeen = new Set();
  const documentHolders = new Map(); // urlKey of a PDF or embedded document -> the pages that show or link it
  const isRelevant = (page) => ['menu', 'allergen', 'nutrition', 'dietary'].includes(page?.type);

  // A picture on a page. It is recorded, as a source this system can't read, when it is named like
  // a menu ("allergenmenu1.jpg", "7.14 menu.png") and sits on a menu or allergy page that has no
  // readable menu of its own. Other pictures are just pictures.
  const considerImage = (link, from) => {
    const key = links.urlKey(link.url);
    if (imagesSeen.has(key) || images >= limits.maxImages) return;
    if (!(isRelevant(from) && !from.looksLikeMenu && RELEVANT_FILE.test(`${link.text} ${decodeURIComponent(new URL(link.url).pathname)}`))) return;
    imagesSeen.add(key);
    images += 1;
    record({ url: link.url, text: link.text, depth: from.depth + 1, foundOn: from.url, type: from.type, format: 'image', score: 0 }, {
      status: 'unsupported',
      reason: `${from.type} image: this system cannot read text in images (no OCR), so it was not analyzed`,
    });
  };

  // Decides what to do with a link found on `from` (a page record, or null for the sitemap).
  // Returns true when the link was queued as a promising page.
  const consider = (found, from, foundOn) => {
    if (found.kind === 'image') { considerImage(found, from); return false; }
    const onRelevantPage = isRelevant(from) && from.depth > 0; // a home page that shows a few dishes is still a home page
    // A document on a menu or allergy page (a PDF in a frame, or a link to one) belongs to that page.
    const isDocument = found.kind === 'embed' || links.fileType(found.url) === 'pdf';
    if (isDocument && from) {
      const holders = documentHolders.get(links.urlKey(found.url)) ?? new Set();
      documentHolders.set(links.urlKey(found.url), holders.add(from.url));
    }
    const link = isDocument && onRelevantPage ? { ...found, text: `${found.text} (${from.type})`.trim() } : found;
    const key = links.urlKey(link.url);
    const depth = (from?.depth ?? 0) + 1;
    const verdict = links.scoreLink(link, siteHost);
    // A link first met on a menu page ("dinner and cocktails" -> /new-page-2) is most likely one of
    // its sub-menus, whatever its address says. (Links met earlier are the site's navigation.)
    if (onRelevantPage && !seen.has(key) && !verdict.skip && !verdict.external && verdict.score >= 0 && verdict.score < 50) {
      Object.assign(verdict, { score: 50, type: verdict.type === 'other' ? from.type : verdict.type });
    }
    const waiting = candidates.get(key);
    if (waiting) { // seen before with other link text: keep whichever says more
      if (!verdict.skip && verdict.score > waiting.score) Object.assign(waiting, { score: verdict.score, type: verdict.type, text: link.text });
      return false;
    }
    if (seen.has(key)) return false;
    seen.add(key);
    const scored = { ...link, ...verdict, depth, foundOn };
    if (verdict.skip) {
      ignore(verdict.skip);
      // A menu that lives on an ordering platform is worth knowing about, even though it isn't crawled.
      if (verdict.note) record({ ...scored, external: true, type: 'menu' }, { status: 'skipped', reason: verdict.skip });
      return false;
    }
    if (verdict.format === 'image' || verdict.format === 'document') {
      // A link that points straight at an image or a Word file ("Menu" -> menu.jpg).
      if (verdict.score < 50 || images >= limits.maxImages || imagesSeen.has(key)) return false;
      imagesSeen.add(key);
      images += 1;
      const reason = verdict.format === 'image'
        ? 'menu image: this system cannot read text in images (no OCR), so it was not analyzed'
        : 'Word/Excel document: not a supported format, so it was not analyzed';
      record({ ...scored, type: verdict.type === 'other' ? from?.type ?? 'other' : verdict.type, format: verdict.format === 'image' ? 'image' : 'unknown' }, { status: 'unsupported', reason });
      return false;
    }
    candidates.set(key, scored);
    return verdict.score >= 50;
  };

  // The next link to read: the best-scoring one, then a few unlabeled pages linked from the home
  // page, which are read (for free) and judged by their content instead of their address.
  // A section ("/menu-roll/…") whose first two pages had nothing is not read page after page: those
  // are usually one page per dish. Allergy-related links are exempt.
  const section = (url) => { const u = new URL(url); return `${u.hostname}${u.pathname.replace(/[^/]*$/, '')}`; };
  const emptyUnder = new Map();
  const usefulUnder = new Set();
  const noteSection = (page) => {
    if (page.depth === 0 || page.thin || new URL(page.url).pathname.split('/').filter(Boolean).length < 2) return;
    if (page.priority > 0) usefulUnder.add(section(page.url));
    else emptyUnder.set(section(page.url), (emptyUnder.get(section(page.url)) ?? 0) + 1);
  };
  let exploratory = 0;
  const next = () => {
    for (const [key, c] of candidates) {
      if (c.score < 70 && emptyUnder.get(section(c.url)) >= 2 && !usefulUnder.has(section(c.url))) {
        candidates.delete(key);
        ignore('in a section whose other pages had no menu or allergy content');
      }
    }
    let best = null;
    // Pages nearer the home page, and nearer the top of the site, are read first.
    const rank = (c) => c.score - 10 * (c.depth - 1) - 5 * Math.max(0, new URL(c.url).pathname.split('/').filter(Boolean).length - 2);
    for (const c of candidates.values()) if (c.score >= FOLLOW_SCORE && (!best || rank(c) > rank(best))) best = c;
    if (!best && exploratory < limits.maxExploratory) {
      best = [...candidates.values()].find((c) => c.score === 0 && c.depth === 1 && !c.external && c.format === 'html') ?? null;
      if (best) exploratory += 1;
    }
    if (best) candidates.delete(links.urlKey(best.url));
    return best;
  };

  let renders = 0;
  // Reads a page in a real browser with Firecrawl (1 credit), for pages a plain request can't read.
  const render = async (page) => {
    if (renders >= limits.maxRenders || !canSpend(1)) return null;
    renders += 1;
    try {
      const data = await firecrawl.scrape({ url: page.finalUrl ?? page.url, formats: ['markdown', 'links'], onlyMainContent: false, timeout: 60000 });
      charge(data.metadata?.creditsUsed ?? 1, 'render', page.url);
      const markdown = data.markdown ?? '';
      // The words a visitor reads, without link addresses and image names: "allergenmenu.jpg" in an
      // address is not text about allergens.
      const text = markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[^\S\n]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
      const listed = (data.links ?? []).map((l) => ({ url: links.normalizeUrl(typeof l === 'string' ? l : l?.url ?? '', page.url), text: '', kind: 'link' })).filter((l) => l.url);
      page.via = 'firecrawl';
      return { text, title: data.metadata?.title ?? '', found: [...links.extractMarkdownLinks(markdown, page.url), ...listed] };
    } catch (error) {
      report.errors.push({ url: page.url, error: `could not render the page: ${error.message}` });
      return null;
    }
  };

  const readPage = async (link) => {
    const prior = saved.get(links.urlHash(link.url));
    if (!options.force && prior && prior.failed_attempts >= limits.maxPageFailures && prior.last_fetched_at
      && Date.now() - new Date(prior.last_fetched_at).getTime() < limits.retryFailedPageDays * 864e5) {
      record(link, { status: 'skipped', reason: `failed ${prior.failed_attempts} times; not tried again for ${limits.retryFailedPageDays} days after the last attempt`, failedAttempts: prior.failed_attempts });
      return;
    }
    if (!(await mayFetch(link.url))) {
      record(link, { status: 'skipped', reason: "disallowed by the site's robots.txt" });
      return;
    }
    const page = record(link, { status: 'scraped', attempted: true, via: 'fetch' });
    const res = await fetchPage(link.url);
    page.httpStatus = res.status ?? null;
    let content = null; // { text, title, description, headings, found }
    if (res.ok) {
      page.finalUrl = links.normalizeUrl(res.finalUrl) ?? link.url;
      const finalKey = links.urlKey(page.finalUrl);
      if (finalKey !== links.urlKey(link.url)) {
        if (seen.has(finalKey) && !candidates.has(finalKey)) {
          Object.assign(page, { status: 'skipped', reason: `redirects to ${page.finalUrl}, which is already covered` });
          return;
        }
        candidates.delete(finalKey);
        seen.add(finalKey);
        const finalHost = host(page.finalUrl);
        if (SOCIAL_SITES.test(finalHost) || ORDERING_SITES.test(finalHost)) {
          Object.assign(page, { status: 'skipped', external: true, reason: `redirects to ${finalHost}, which is not crawled` });
          return;
        }
        if (page.depth === 0) siteHost = finalHost;               // the restaurant's site has moved
        else if (!links.sameSite(page.finalUrl, siteHost)) page.external = true;
      }
    }
    if (!res.ok) {
      // A home page that timed out gets one try with Firecrawl's browser. A site that answered "no"
      // (401/403: it refuses automated requests) or doesn't exist is not tried another way.
      const refused = res.status === 401 || res.status === 403;
      const rendered = page.depth === 0 && !res.status && res.transient ? await render(page) : null;
      if (!rendered || rendered.text.length < 100) {
        const reason = refused ? `${res.error}: the site refuses automated requests, so it was not read` : res.error;
        Object.assign(page, { status: 'failed', reason, failedAttempts: page.failedAttempts + 1 });
        report.errors.push({ url: page.url, error: reason });
        return;
      }
      content = { ...rendered, headings: [] };
    } else if (res.kind === 'pdf') {
      page.format = 'pdf';
      const parsed = await pdfText(res.bytes).catch((error) => ({ error: error.message }));
      if (parsed?.error) {
        Object.assign(page, { status: 'unsupported', reason: `could not be read as a PDF (${parsed.error}); not analyzed` });
        return;
      }
      if (parsed && parsed.text.length < 200) {
        Object.assign(page, { status: 'unsupported', reason: `PDF with no readable text (scanned or image-only, ${parsed.pages} page${parsed.pages === 1 ? '' : 's'}); not analyzed` });
        return;
      }
      page.pdfPages = parsed?.pages ?? 1;
      if (!parsed) page.bytesHash = sha(res.bytes); // PDF library not installed: can't see the text
      content = { text: parsed?.text ?? '', title: '', description: '', headings: [], found: [] };
    } else if (res.kind !== 'html') {
      const what = res.kind === 'image' ? 'image: this system cannot read text in images (no OCR), so it was not analyzed' : `not a web page or PDF (${res.contentType}); not analyzed`;
      Object.assign(page, { status: 'unsupported', format: res.kind === 'image' ? 'image' : 'unknown', reason: what });
      return;
    } else {
      page.format = 'html';
      content = { text: links.htmlToText(res.html), ...links.htmlMeta(res.html), found: links.extractLinks(res.html, page.finalUrl) };
      // Too little text, or a home page with hardly any links of its own: the page is built in the
      // browser. Render it if it matters enough.
      const ownLinks = new Set(content.found.filter((l) => l.kind === 'link' && links.sameSite(l.url, siteHost)).map((l) => links.urlKey(l.url))).size;
      const needsBrowser = content.text.length < THIN_TEXT ? page.depth === 0 || link.score >= 60 : page.depth === 0 && ownLinks < 4;
      if (needsBrowser) {
        const rendered = await render(page);
        if (rendered && rendered.text.length > content.text.length) content = { ...content, ...rendered, title: rendered.title || content.title, found: [...content.found, ...rendered.found] };
      }
    }

    page.linkScore = link.score;
    page.linkType = page.depth === 0 ? 'home' : link.type;
    absorb(page, content);
  };

  // Takes in what a page says: what kind of page it is, how much it deserves AI extraction, and
  // the links on it. Called again if the page is later rendered in a browser.
  const absorb = (page, content) => {
    page.wasRead = true;
    page.failedAttempts = 0;
    page.title = content.title || page.title || null;
    page.text = content.text;
    const thin = page.format === 'html' ? content.text.length < THIN_TEXT : !content.text;
    const judged = links.pageSignals(content, page.linkType);
    page.type = judged.type;
    page.looksLikeMenu = judged.looksLikeMenu;
    page.signals = judged.signals;
    page.thin = false;
    if (thin && page.via === 'firecrawl') {
      // Even a browser found next to nothing on it: there is nothing for the AI to read.
      page.priority = 0;
      page.contentHash = sha(content.text);
    } else if (thin) {
      // Unreadable without a browser: all we know is what the link said.
      page.thin = true;
      page.priority = page.linkScore >= 60 ? page.linkScore : 0;
      page.contentHash = page.bytesHash ?? null;
    } else {
      page.priority = judged.priority;
      page.contentHash = sha(content.text);
    }
    page.relevance = page.priority;
    noteSection(page);
    log(`  read ${page.url}  [${page.type}${page.thin ? ', needs a browser' : ''}${page.via === 'firecrawl' ? ', rendered' : ''}]`);
    const before = images;
    let leads = 0;
    if (page.depth < limits.maxDepth && !page.external) for (const found of content.found) leads += consider(found, page, page.url) ? 1 : 0;
    else for (const found of content.found.filter((l) => l.kind === 'image')) considerImage(found, page); // links aren't followed from here, but its menu images still count
    // A page the site calls its menu or allergen guide, with nothing readable on it: say why.
    if (page.depth > 0 && page.priority === 0 && page.linkScore >= 50 && isRelevant(page)) {
      page.reason = images > before ? `read: no readable text; its content appears to be ${images - before === 1 ? 'an image' : 'images'}, recorded separately as unsupported`
        : leads > 0 ? 'read: no menu text of its own; it links to the menus'
          : page.format === 'pdf' || content.text.length > 1500 ? 'read: nothing recognized as a food menu or allergy information'
            : 'read: no readable menu or allergy text on it (it may only link to the menus, or hold them as images, which this system cannot read)';
    }
  };

  log(`Crawling ${restaurant.name}: ${website}`);
  seen.add(links.urlKey(website));
  await readPage({ url: website, depth: 0, score: 1000, type: 'home', format: 'html', text: '' });
  const home = pages[0];
  if (!home?.wasRead) {
    return { status: 'failed', error: `The website could not be read: ${home?.reason ?? 'unknown error'}`, pages };
  }
  // Pages the site lists in its sitemap, judged by address alone (a sitemap has no link text).
  const origin = new URL(home.finalUrl ?? website).origin;
  const listed = (await sitemapUrls(origin))
    .map((url) => links.normalizeUrl(url))
    .filter((url) => url && links.sameSite(url, siteHost))
    .map((url) => ({ url, text: '', kind: 'link', verdict: links.scoreLink({ url, text: '' }, siteHost) }))
    .filter((l) => !l.verdict.skip && l.verdict.score >= 60)
    .sort((a, b) => b.verdict.score - a.verdict.score)
    .slice(0, 10);
  for (const link of listed) consider(link, home, `${origin}/sitemap.xml`);

  let read = 1;
  const followLinks = async () => {
    while (read < limits.maxPages) {
      if (!timeLeft()) { limitHit = `time limit of ${limits.maxSeconds}s`; break; }
      const link = next();
      if (!link) break;
      await readPage(link);
      read += 1;
    }
  };
  await followLinks();
  // Nothing readable anywhere, yet the site links to a page it calls its menu: that page is
  // probably drawn by JavaScript. Render the most likely one or two (1 credit each) and carry on
  // from whatever they link to.
  if (!pages.some((p) => p.wasRead && p.priority > 0)) {
    const hopefuls = pages
      .filter((p) => p.wasRead && p.format === 'html' && p.depth > 0 && p.linkScore >= 60 && p.via !== 'firecrawl')
      .sort((a, b) => b.linkScore - a.linkScore);
    for (const page of hopefuls) {
      const rendered = await render(page);
      if (!rendered) break; // render limit or credit limit reached
      if (rendered.text.length > page.text.length) absorb(page, { ...rendered, headings: [] });
      await followLinks();
      if (page.priority > 0) break;
    }
  }
  // Promising links there was no room for are recorded (the best ten), so it's clear they were not looked at.
  const unread = [...candidates.values()].filter((link) => link.score >= FOLLOW_SCORE).sort((a, b) => b.score - a.score);
  if (unread.length > 0) limitHit ??= `limit of ${limits.maxPages} pages per restaurant`;
  for (const link of unread.slice(0, 10)) record(link, { status: 'skipped', reason: `not read: ${limitHit} reached` });
  for (let i = 10; i < unread.length; i += 1) ignore('promising, but over the page limit');

  // ---------- 2. Choose and 3. extract ----------
  const allergenIds = (await listAllergens(db)).map((a) => a.id);
  const extraction = buildExtraction(allergenIds);
  // A home page that shows a few dishes isn't worth paying for when the site has a real menu page
  // (allergy wording on it is still picked up by the keyword rules, for free).
  const hasMenuPage = pages.some((p) => p.wasRead && p.depth > 0 && p.priority > 0 && ['menu', 'allergen', 'nutrition', 'dietary'].includes(p.type));
  for (const page of pages) {
    if (page.depth === 0 && page.wasRead && page.priority > 0 && hasMenuPage && (page.signals?.allergy ?? 0) < 3) {
      Object.assign(page, { priority: 0, relevance: 0, reason: 'read: not sent to AI extraction, because the site has dedicated menu pages' });
    }
  }
  const worth = pages
    .filter((p) => p.wasRead && p.status === 'scraped' && p.priority > 0)
    .sort((a, b) => b.priority - a.priority);
  for (const page of worth) page.relevance = page.priority;
  const contents = new Set();
  const itemsSeen = new Set();
  const chosen = []; // { url, words } of pages already picked, to spot the same menu in two formats
  const wordsOf = (text) => new Set(text.toLowerCase().match(/[a-z]{3,}/g) ?? []);
  const alike = (a, b) => {
    let shared = 0;
    for (const word of a) if (b.has(word)) shared += 1;
    return shared / (a.size + b.size - shared || 1);
  };
  let slots = limits.maxExtractPages;
  let outOfCredits = false;
  for (const page of worth) {
    if (page.contentHash && contents.has(page.contentHash)) {
      Object.assign(page, { status: 'skipped', reason: 'same content as another page of this site' });
      continue;
    }
    if (page.contentHash) contents.add(page.contentHash);
    // A web page that just shows or links a PDF menu: the PDF is the menu, and it is extracted itself.
    const itsPdf = page.format === 'html' && (page.signals?.allergy ?? 0) < 3
      ? worth.find((doc) => doc.format === 'pdf' && documentHolders.get(links.urlKey(doc.url))?.has(page.url))
      : null;
    if (itsPdf) {
      Object.assign(page, { reason: `read: not sent to AI extraction, because its menu is the PDF it shows (${itsPdf.url}), which is extracted instead` });
      continue;
    }
    if (page.text && !page.thin) {
      const words = wordsOf(page.text);
      const twin = chosen.find((other) => alike(words, other.words) >= 0.75);
      if (twin) {
        Object.assign(page, { status: 'skipped', reason: `nearly the same content as ${twin.url}` });
        continue;
      }
      chosen.push({ url: page.url, words });
    }
    const prior = saved.get(page.hash);
    const upToDate = !options.force && prior?.extraction_status === 'done' && prior.extraction_version === EXTRACTION_VERSION && !!prior.content_hash;
    if (upToDate && page.contentHash && prior.content_hash === page.contentHash) {
      Object.assign(page, { status: 'unchanged', extractionStatus: 'done', reason: 'content unchanged since the last crawl: saved results kept, no AI extraction' });
      slots -= 1;
      continue;
    }
    page.extractionStatus = 'pending';
    if (options.noFirecrawl && slots > 0) {
      slots -= 1;
      limitHit ??= 'AI extraction turned off for this run';
      page.reason = 'would be sent to AI extraction (turned off for this run)';
      continue;
    }
    const cost = 5 + Math.max(0, (page.pdfPages ?? 1) - 1); // Firecrawl charges a credit per PDF page
    if (slots <= 0 || outOfCredits || !canSpend(cost) || !timeLeft()) {
      const why = slots <= 0 ? `limit of ${limits.maxExtractPages} AI-extracted pages per restaurant`
        : !timeLeft() ? `time limit of ${limits.maxSeconds}s` : 'Firecrawl credit limit for this crawl';
      limitHit ??= why;
      Object.assign(page, { status: 'skipped', reason: `read, but not sent to AI extraction: ${why} reached` });
      continue;
    }
    slots -= 1;
    const target = page.finalUrl ?? page.url;
    try {
      // A page only a browser can read has no free fingerprint: 1 credit to see if it changed.
      if (page.thin && upToDate && !page.bytesHash) {
        const data = await firecrawl.scrape({ url: target, formats: ['markdown'], onlyMainContent: true, timeout: 60000 });
        charge(data.metadata?.creditsUsed ?? 1, 'change check', page.url);
        if (sha(data.markdown ?? '') === prior.content_hash) {
          Object.assign(page, { status: 'unchanged', extractionStatus: 'done', via: 'firecrawl', reason: 'content unchanged since the last crawl: saved results kept, no AI extraction' });
          continue;
        }
      }
      log(`  extracting ${page.url}`);
      let result;
      try {
        result = await extractPage(target, extraction);
      } catch (error) {
        if (/out of credits|40[0-4]|not found/i.test(error.message)) throw error;
        await sleep(5000); // one more try for a timeout or a busy server
        result = await extractPage(target, extraction);
      }
      charge(result.credits, 'AI extraction', page.url);
      if (!result.json) throw new Error('the AI extraction returned nothing');
      const checked = checkExtraction(result.json, result.markdown, extraction.allergens);
      // A site's whole menu is often repeated on every menu page: a dish already taken from an
      // earlier page (same section, name and description) is not saved again from this one.
      const itemKey = (item) => tight(`${item.section ?? ''}|${item.name}|${item.description ?? ''}`);
      const fresh = checked.items.filter((item) => !itemsSeen.has(itemKey(item)));
      checked.items.forEach((item) => itemsSeen.add(itemKey(item)));
      if (fresh.length < checked.items.length) log(`    ${checked.items.length - fresh.length} items already found on another page of this site, not repeated`);
      checked.items = fresh;
      page.items = checked.items;
      page.statements = checked.statements ?? undefined; // undefined: keep the statements already saved
      page.content = result.markdown;
      if (page.thin && !page.bytesHash) page.contentHash = sha(result.markdown);
      Object.assign(page, { extractionStatus: 'done', extractionVersion: EXTRACTION_VERSION, title: page.title ?? result.title });
      report.dropped.push(...checked.dropped.map((d) => ({ url: page.url, ...d })));
      report.missed.push(...checked.missed.map((line) => ({ url: page.url, line })));
      log(`    ${checked.items.length} items, ${checked.statements?.length ?? 0} statements${checked.dropped.length ? `, ${checked.dropped.length} dropped by the checks` : ''}`);
    } catch (error) {
      Object.assign(page, { extractionStatus: 'failed', extractionError: error.message, reason: `AI extraction failed: ${error.message}` });
      report.errors.push({ url: page.url, error: `AI extraction failed: ${error.message}` });
      if (/out of credits/i.test(error.message)) outOfCredits = true;
    }
  }

  // Allergy warnings found by wording alone, on every page read (free). Footers are where "tell
  // your server about allergies" tends to live, and the AI only reads a page's main content.
  const quoted = new Set(pages.flatMap((p) => p.statements ?? []).map((s) => s.statement.toLowerCase()));
  for (const page of pages) {
    if (!page.wasRead || !page.text || page.status === 'unchanged') continue;
    const prior = saved.get(page.hash);
    if (!page.items && !options.force && prior?.content_hash && prior.content_hash === page.contentHash) continue; // unchanged: keep what's saved
    const ruled = ruleStatements(page.text, page.statements ?? [], extraction.allergens);
    if (!page.items) report.missed.push(...ruled.missed.map((line) => ({ url: page.url, line })));
    const byRule = ruled.statements.filter((s) => !quoted.has(s.statement.toLowerCase()));
    byRule.forEach((s) => quoted.add(s.statement.toLowerCase()));
    if (page.items && page.statements === undefined) continue; // the AI's statement list was unusable: leave saved ones alone
    page.statements = [...(page.statements ?? []), ...byRule];
  }
  for (const page of pages) {
    if (page.wasRead && page.status === 'scraped' && !page.priority) page.reason ??= 'read: no menu or allergy content found on it';
    if (!page.content && page.text && page.status !== 'unchanged' && (page.priority > 0 || page.statements?.length)) page.content = page.text;
  }

  const failures = report.errors.length > 0;
  return { status: failures || limitHit ? 'partial' : 'succeeded', error: failures ? report.errors.map((e) => e.error).join('; ') : null, pages, limitHit };
}

// ---------- Which restaurant, and its website ----------

// The official website from Google Places, for a restaurant we have no website saved for.
async function placeFromGoogle(placeId) {
  if (!GOOGLE_KEY) return null;
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: { 'X-Goog-Api-Key': GOOGLE_KEY, 'X-Goog-FieldMask': 'id,displayName,websiteUri' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;
  const place = await res.json();
  return { name: place.displayName?.text ?? '', website: place.websiteUri ?? null };
}

// Looks a restaurant up by its Google place ID, the way the rest of the app identifies restaurants.
// The website comes from an earlier crawl or the menu scraper, else from Google Places. A place we
// don't have yet is added exactly as the map page adds it (unique google_place_id: never a second row).
async function resolveRestaurant(db, placeId) {
  let row = await store.restaurantByPlace(db, placeId);
  let website = row?.website_url ?? null;
  if (!row || !website) {
    const place = await placeFromGoogle(placeId).catch(() => null);
    if (!row && place?.name) {
      await db.query(
        'INSERT INTO restaurants (google_place_id, name) VALUES (?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name)',
        [placeId, place.name.trim().slice(0, 100)],
      );
      row = await store.restaurantByPlace(db, placeId);
    }
    website ??= place?.website ?? null;
  }
  if (!row) throw Object.assign(new Error('That restaurant is not in our database and Google Places did not return it.'), { code: 'NOT_FOUND' });
  if (!website) throw Object.assign(new Error('No website is known for that restaurant (Google Places lists none).'), { code: 'NO_WEBSITE' });
  return { restaurantId: row.restaurant_id, name: row.name, placeId: row.google_place_id, website };
}

module.exports = { crawlRestaurant, resolveRestaurant, LIMITS };
