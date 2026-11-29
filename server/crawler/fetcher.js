// Free page reading for the site crawler: plain web requests (no Firecrawl credits), robots.txt,
// sitemaps and PDF text. Firecrawl is only used by crawl.js, for pages this can't read.
const { host } = require('../scripts/scrapeMenus');

const USER_AGENT = 'Mozilla/5.0 (compatible; AllergEats menu research)';
const HOST_GAP_MS = 1000;        // at most one request a second to the same website
const MAX_HTML_BYTES = 3 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_BYTES = 7*1024*1024;
const GEMINI_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const lastRequestAt = new Map();
async function politeFetch(url, options) {
  const key = host(url);
  const wait = (lastRequestAt.get(key) ?? 0) + HOST_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(key, Date.now());
  return fetch(url, { redirect: 'follow', headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/pdf;q=0.9,*/*;q=0.5' }, ...options });
}

// Reads at most `limit` bytes of a response body.
async function readBody(res, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > limit) throw new Error(`larger than ${Math.round(limit / 1048576)} MB`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// One page with a plain web request. Returns
//   { ok: true, status, finalUrl, kind: 'html' | 'pdf' | 'image' | 'other', html?, bytes? }
//   { ok: false, status?, error, transient }   transient: worth trying again later (timeout, 5xx, 429)
// A transient failure is retried once before it is reported.
async function fetchPage(url, { timeoutMs = 15000, keepImages = false } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const result = await fetchOnce(url, timeoutMs, { keepImages });
    if (result.ok || !result.transient || attempt === 2) return result;
    await sleep(2000);
  }
}

async function fetchOnce(url, timeoutMs, {keepImages = false} = {}) {
  try {
    const res = await politeFetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      res.body?.cancel().catch(() => {});
      return { ok: false, status: res.status, error: `HTTP ${res.status}`, transient: res.status >= 500 || res.status === 429 || res.status === 408 };
    }
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    const base = { ok: true, status: res.status, finalUrl: res.url || url };
    if (type.includes('pdf') || (/\.pdf$/i.test(new URL(base.finalUrl).pathname) && !type.includes('html'))) {
      return { ...base, kind: 'pdf', bytes: await readBody(res, MAX_FILE_BYTES) };
    }
    if (type.startsWith('image/')) {
      const mimeType = type.split(';')[0].trim();
      if (!keepImages || !GEMINI_IMAGE_TYPES.includes(mimeType)) {
        res.body?.cancel().catch(() => {});
        return { ...base, kind: 'image', mimeType };
      }
      return { ...base, kind: 'image', mimeType, bytes: await readBody(res, MAX_IMAGE_BYTES) };
    }
    
    if (type && !/html|xml|text\/plain/.test(type)) {
      res.body?.cancel().catch(() => {});
      return { ...base, kind: 'other', contentType: type };
    }
    return { ...base, kind: 'html', html: (await readBody(res, MAX_HTML_BYTES)).toString('utf8') };
  } catch (error) {
    const timedOut = error.name === 'TimeoutError' || error.name === 'AbortError';
    const reason = timedOut ? `no response within ${timeoutMs / 1000}s` : (error.cause?.code ?? error.message);
    // A name that doesn't resolve or a certificate problem won't fix itself in two seconds.
    const permanent = /ENOTFOUND|CERT|SELF_SIGNED|ERR_INVALID_URL|larger than/i.test(String(reason));
    return { ok: false, error: `request failed: ${reason}`, transient: !permanent };
  }
}

// robots.txt for a site, as a function path -> may we fetch it. Follows the rules for all crawlers
// ("User-agent: *"); the longest matching rule wins, as the standard says. No robots.txt = allowed.
async function loadRobots(origin) {
  let text = '';
  try {
    const res = await politeFetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(8000) });
    if (res.ok && !(res.headers.get('content-type') ?? '').includes('html')) text = (await readBody(res, 512 * 1024)).toString('utf8');
    else res.body?.cancel().catch(() => {});
  } catch { /* unreachable robots.txt: nothing is disallowed */ }
  return parseRobots(text);
}

function parseRobots(text) {
  const rules = [];
  let applies = false;
  let inAgents = false; // consecutive User-agent lines share one group of rules
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const [, field, value = ''] = line.match(/^([a-z-]+)\s*:\s*(.*)$/i) ?? [];
    if (!field) continue;
    if (/^user-agent$/i.test(field)) {
      applies = inAgents ? applies || value === '*' : value === '*';
      inAgents = true;
      continue;
    }
    inAgents = false;
    if (applies && /^(?:allow|disallow)$/i.test(field) && value) rules.push({ allow: /^allow$/i.test(field), path: value });
  }
  const toRegex = (path) => new RegExp(`^${path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);
  const compiled = rules.map((rule) => ({ ...rule, re: toRegex(rule.path) }));
  return (pathAndQuery) => {
    const match = compiled.filter((rule) => rule.re.test(pathAndQuery)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
    return match ? match.allow : true;
  };
}

// The page addresses a site lists in its sitemap (one level of nested sitemaps is followed).
async function sitemapUrls(origin, { limit = 3000 } = {}) {
  const read = async (url) => {
    try {
      const res = await politeFetch(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) { res.body?.cancel().catch(() => {}); return []; }
      const xml = (await readBody(res, MAX_HTML_BYTES)).toString('utf8');
      return [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/g)].map((m) => m[1].replace(/&amp;/g, '&'));
    } catch {
      return [];
    }
  };
  const urls = await read(`${origin}/sitemap.xml`);
  const nested = urls.filter((u) => /sitemap[^/]*\.xml/i.test(u)).slice(0, 4);
  for (const url of nested) urls.push(...await read(url));
  return [...new Set(urls)].filter((u) => !/\.xml(?:$|\?)/i.test(u)).slice(0, limit);
}

// The text of a PDF. `text` is empty for a scanned (image-only) PDF: this does no OCR.
// Returns null when the PDF library isn't installed (run `npm install` in server/).
async function pdfText(bytes) {
  let unpdf;
  try { unpdf = require('unpdf'); } catch { return null; }
  const pdf = await unpdf.getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
  const { totalPages, text } = await unpdf.extractText(pdf, { mergePages: false });
  return { pages: totalPages, text: (Array.isArray(text) ? text : [text]).join('\n').replace(/[^\S\n]+/g, ' ').trim() };
}

module.exports = { fetchPage, loadRobots, parseRobots, sitemapUrls, pdfText, USER_AGENT };
