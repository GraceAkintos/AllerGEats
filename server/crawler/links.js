// Link discovery for the site crawler: cleaning up URLs, pulling links out of a page, and deciding
// which ones are worth following. Nothing here makes a network request.
const { createHash } = require('node:crypto');
const { ORDERING_SITES, SOCIAL_SITES, host } = require('../scripts/scrapeMenus');

const TRACKING_PARAM = /^(?:utm_\w+|fbclid|gclid|y_source|mc_[ce]id|cid|_ga|srsltid|mibextid)$/i;

// An absolute http(s) URL without its #fragment or tracking parameters; null if it isn't a web link.
function normalizeUrl(href, base) {
  let url;
  try { url = new URL(String(href).trim(), base); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
  if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '');
  return url.href;
}

// Two URLs with the same key are the same page: http vs https, "www.", a trailing slash, index.html
// and capitals don't make a different page.
function urlKey(url) {
  const u = new URL(url);
  const pathname = u.pathname.replace(/\/(?:index\.(?:html?|php))?$/i, '') || '/';
  return `${u.hostname.replace(/^www\./, '')}${pathname}${u.search}`.toLowerCase();
}
const urlHash = (url) => createHash('sha256').update(urlKey(url)).digest('hex');

// Hosts where each customer gets a subdomain, so "the same site" means the same full host.
const SHARED_HOSTS = /(?:^|\.)(?:square\.site|wixsite\.com|weebly\.com|godaddysites\.com|squarespace\.com|wordpress\.com|webflow\.io|myshopify\.com|github\.io|business\.site|sites\.google\.com)$/i;
const siteRoot = (hostname) => (SHARED_HOSTS.test(hostname) ? hostname : hostname.split('.').slice(-2).join('.'));
// Same website: the same domain, including its subdomains (locations.example.com and www.example.com).
const sameSite = (url, siteHost) => siteRoot(host(url)) === siteRoot(siteHost);

const fileType = (url) => {
  const ext = new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1].toLowerCase();
  if (!ext) return 'page';
  if (ext === 'pdf') return 'pdf';
  if (/^(?:jpe?g|png|gif|webp|avif|heic|bmp|tiff?)$/.test(ext)) return 'image';
  if (/^(?:docx?|xlsx?|pptx?)$/.test(ext)) return 'document';
  if (/^(?:css|js|mjs|json|xml|rss|zip|mp[34]|mov|avi|ico|woff2?|ttf|svg|txt|ics|vcf|apk|dmg|exe)$/.test(ext)) return 'asset';
  return 'page';
};

const decodeEntities = (text) => text
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&quot;/gi, '"')
  .replace(/&(?:#39|apos|rsquo|lsquo);/gi, "'")
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&#(\d+);/g, (m, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi, (m, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&[a-z]+;/gi, ' ');

const withoutCode = (html) => html.replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<noscript\b[\s\S]*?<\/noscript>|<svg\b[\s\S]*?<\/svg>/gi, ' ');
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3]).trim() : null;
};
const plain = (html) => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// A page's readable text, one block (paragraph, heading, list item, table row) per line.
function htmlToText(html) {
  return decodeEntities(withoutCode(html)
    .replace(/<(?:br|hr)\b[^>]*>|<\/(?:p|div|li|h[1-6]|tr|section|article|header|footer|dd|dt|blockquote|figcaption)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

// The title, description and main headings: what the page says it is about. Smaller headings are
// left out: they are often just links to other pages ("allergen friendly" under a menu's heading).
function htmlMeta(html) {
  const clean = withoutCode(html);
  const meta = (name) => {
    const tag = clean.match(new RegExp(`<meta\\b[^>]*(?:name|property)\\s*=\\s*["']${name}["'][^>]*>`, 'i'))?.[0];
    return tag ? attr(tag.slice(5), 'content') : null;
  };
  return {
    title: plain(clean.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '') || meta('og:title') || '',
    description: meta('description') ?? meta('og:description') ?? '',
    headings: [...clean.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => plain(m[1])).filter(Boolean).slice(0, 40),
  };
}

// Every link on an HTML page: { url, text, kind } where kind is 'link' (an <a>), 'embed' (an
// embedded document, e.g. a PDF menu in an <iframe>) or 'image'. `text` is what a visitor would
// read or hear for the link: its words, aria-label, title, and the alt text of images inside it.
function extractLinks(html, pageUrl) {
  const clean = withoutCode(html);
  const baseTag = clean.match(/<base\b[^>]*>/i)?.[0];
  const base = normalizeUrl((baseTag && attr(baseTag.slice(5), 'href')) || pageUrl, pageUrl) ?? pageUrl;
  const links = [];
  const add = (href, text, kind) => {
    const url = href && !/^(?:#|javascript:|mailto:|tel:|sms:|data:)/i.test(href) ? normalizeUrl(href, base) : null;
    if (url) links.push({ url, text: (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), kind });
  };
  for (const m of clean.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const alts = [...m[2].matchAll(/<img\b([^>]*)>/gi)].map((img) => attr(img[1], 'alt'));
    const text = [plain(m[2]), attr(m[1], 'aria-label'), attr(m[1], 'title'), ...alts].filter(Boolean).join(' ');
    add(attr(m[1], 'href'), text, 'link');
  }
  for (const m of clean.matchAll(/<(?:iframe|embed)\b([^>]*)>/gi)) add(attr(m[1], 'src'), attr(m[1], 'title'), 'embed');
  for (const m of clean.matchAll(/<object\b([^>]*)>/gi)) add(attr(m[1], 'data'), attr(m[1], 'title'), 'embed');
  for (const m of clean.matchAll(/<img\b([^>]*)>/gi)) add(attr(m[1], 'src') ?? attr(m[1], 'data-src'), attr(m[1], 'alt'), 'image');
  return links;
}

// The same, from the markdown Firecrawl returns for a page it rendered in a browser.
function extractMarkdownLinks(markdown, pageUrl) {
  const links = [];
  for (const m of markdown.matchAll(/(!?)\[((?:[^\]\\]|\\.)*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    const url = normalizeUrl(m[3], pageUrl);
    if (url) links.push({ url, text: m[2].replace(/!?\[|\]|\\/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200), kind: m[1] ? 'image' : 'link' });
  }
  return links;
}

// ---------- Which links are worth following ----------

// What a link or page seems to be about, best first. `weight` is how much it is worth.
const TOPICS = [
  { type: 'allergen', weight: 100, re: /allerg|food sensitiv/i },
  { type: 'nutrition', weight: 80, re: /nutrition|ingredient/i },
  { type: 'dietary', weight: 70, re: /dietary|special diet|gluten|celiac|coeliac|vegan|food safety|nut free/i },
  { type: 'menu', weight: 60, re: /menu/i },
  { type: 'faq', weight: 45, re: /\bfaqs?\b|frequently asked|\bquestions\b/i },
  { type: 'menu', weight: 35, re: /\b(?:food|eat|eats|dine|dining|dinner|lunch|brunch|breakfast|desserts?|bakery|pastr(?:y|ies)|entrees?|appetizers?|starters|kitchen|drinks?|cocktails?|what we serve|our offerings)\b/i },
];
// Menus less likely to hold what we're after are tried after food menus ("dinner and cocktails" is still a food menu).
const FOOD_MENU = /\b(?:food|dinner|lunch|brunch|breakfast|desserts?|entrees?|appetizers?)\b/i;
const LOWER_PRIORITY = /\b(?:drinks?|beers?|wines?|cocktails?|spirits|bar|happy hour|taps?|on tap|draft|catering|banquets?|private|kids?)\b/i;

// Sections that never hold menu or allergy information.
const IRRELEVANT = /\b(?:careers?|jobs?|employment|hiring|join (?:our|the) team|work with us|privacy|terms|conditions|legal|cookies?|accessibility statement|blog|news|press|events?|calendar|gift ?cards?|e ?gift|merch(?:andise)?|cart|checkout|log ?in|sign ?in|sign ?up|register|my account|rewards?|loyalty|franchis\w*|investors?|donat\w*|sponsor\w*|newsletter|subscribe|unsubscribe|wp admin|wp login|reservations?|reserve|book a table|directions|gallery|photos|testimonials|reviews|sitemap|site map|recipes?)\b/i;
// Ordinary pages that are only worth a look if their content turns out to be relevant.
const UNLIKELY = /\b(?:home|about|about us|our story|story|contact|contact us|locations?|find us|hours|team|history|order online|order now|order|delivery|pickup|feed|tag|category|author)\b/i;
const MORE_SOCIAL = /(^|\.)(?:youtube|youtu\.be|linkedin|pinterest|yelp|tripadvisor|snapchat|threads|whatsapp|google|goo\.gl|apple|bing|opentable|resy|tock|jotform|typeform|formstack|wufoo|surveymonkey|forms\.gle)\.\w+$/i;

const words = (text) => decodeURIComponentSafe(text).replace(/[-_/.+=&?%]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
function decodeURIComponentSafe(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}
const bestTopic = (text) => TOPICS.find((topic) => topic.re.test(text)) ?? null;

// Scores a link found on a restaurant's site. Returns { skip: reason } for links not worth a
// request, otherwise { score, type, external } where a higher score is followed first. A score of
// 0 means nothing about the link says what it is (it may still be looked at by its content).
function scoreLink(link, siteHost) {
  const url = new URL(link.url);
  const kind = fileType(link.url);
  const external = !sameSite(link.url, siteHost);
  const pathText = words(`${url.pathname} ${url.search}`);
  const lastPart = words(url.pathname.split('/').filter(Boolean).pop() ?? '');
  const linkText = words(link.text ?? '');

  if (kind === 'asset' || url.pathname.startsWith('/cdn-cgi/')) return { skip: 'not a page (script, style or media file)' };
  if (SOCIAL_SITES.test(url.hostname) || MORE_SOCIAL.test(url.hostname)) return { skip: 'social media, maps, review or form site' };

  const fromPath = bestTopic(pathText);
  const fromText = bestTopic(linkText);
  const best = [fromPath, fromText].filter(Boolean).sort((a, b) => b.weight - a.weight)[0] ?? null;
  const allergyRelated = best?.type === 'allergen'; // an allergen page is kept wherever it sits

  // A file's folder ("/news/uploads/menu.pdf") says little, so files are judged by their own name.
  if (!allergyRelated && IRRELEVANT.test(kind === 'page' ? `${pathText} ${linkText}` : `${lastPart} ${linkText}`)) {
    return { skip: 'irrelevant section (careers, blog, legal, accounts, …)' };
  }
  if (external) {
    if (ORDERING_SITES.test(url.hostname)) return { skip: 'online ordering platform (linked to, never crawled)', note: !!best };
    // Another site only counts when the link clearly leads to this restaurant's own menu or allergy
    // information: a document (PDF menus often sit on a file host), or an address carrying the
    // restaurant's name (name.menu-platform.com). An article on someone else's site does not.
    const squash = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
    const siteName = squash(siteRoot(siteHost).split('.')[0]);
    const named = siteName.length >= 4 && squash(`${url.hostname}${url.pathname}`).includes(siteName);
    if (!best || best.weight < 60 || !(kind === 'pdf' || kind === 'image' || named)) return { skip: 'external site' };
  }

  let score = best ? best.weight + (fromPath && fromText ? 15 : 0) : 0;
  if (best && kind === 'pdf') score += 10;
  if (best?.type === 'menu' && LOWER_PRIORITY.test(`${pathText} ${linkText}`) && !FOOD_MENU.test(`${pathText} ${linkText}`)) score -= 25;
  if (external) score -= 10;
  if (!best && UNLIKELY.test(`${pathText} ${linkText}`)) score = -1;
  return { score, type: best?.type ?? 'other', external, format: kind === 'page' ? 'html' : kind };
}

// ---------- What a fetched page is actually about ----------

const ALLERGY_WORDS = /allerg|celiac|coeliac|cross[- ]?conta(?:ct|minat)|shared (?:fryer|grill|equipment|kitchen)|dedicated (?:fryer|grill|kitchen)|may contain|\b(?:gluten|dairy|nut|peanut|tree[- ]nut|shellfish|soy|egg|wheat|sesame)[- ]free\b|contains (?:nuts|tree nuts|peanuts|milk|wheat|soy|eggs?)/gi;
const TREE_NUT_WORDS = /\b(?:tree[- ]?nuts?|almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?|pine ?nuts?|brazil nuts?)\b/gi;
const PRICE = /\$\s?\d{1,3}(?:\.\d{2})?\b|\b\d{1,2}\.\d{2}\b/g;
const DISH_WORDS = /\b(?:appetizers?|starters|entr[ée]es?|sandwich(?:es)?|burgers?|salads?|soups?|sides|desserts?|tacos?|pizzas?|pasta|wings|burritos?|sushi|rolls?|noodles?|breakfast|brunch|lunch|dinner|specials|served with|topped with|choice of)\b/gi;
const ALLERGEN_NAMES = /\b(?:milk|dairy|eggs?|wheat|gluten|soy|peanuts?|tree[- ]?nuts?|shellfish|sesame)\b/gi;
// "820 East Walnut Street" and "Bambinos on Walnut" are addresses, not nuts.
const NUT_ADDRESS = /\b(?:walnut|chestnut|almond|pecan|hazelnut)\s+(?:st\b\.?|street|ave\b\.?|avenue|blvd|road|rd\b\.?|grove|creek|lawn)|\bon walnut\b/gi;
const count = (text, re) => (text.match(re) ?? []).length;

// Judges a page by what it says rather than by its address: { type, priority, signals }.
// `priority` is how much the page deserves the (paid) AI extraction; 0 means it isn't worth it.
function pageSignals({ title = '', headings = [], text = '' }, linkType = 'other') {
  // "Fresh ingredients" in a title is a slogan, not an ingredient list, and a description is marketing.
  // The title says what a page is. Its big headings count only when the link to it said nothing:
  // on a menu page they are often links to other pages ("allergen friendly").
  const about = `${title} ${['other', 'home'].includes(linkType) ? headings.join(' ') : ''}`.replace(/ingredients?/gi, ' ');
  const signals = {
    allergy: count(text, ALLERGY_WORDS),
    allergenNames: count(text, ALLERGEN_NAMES),
    treeNuts: count(text.replace(NUT_ADDRESS, ' '), TREE_NUT_WORDS),
    prices: count(text, PRICE),
    dishes: count(text, DISH_WORDS),
    length: text.length,
  };
  const looksLikeMenu = signals.prices >= 6 || signals.dishes >= 10 || (signals.prices >= 3 && signals.dishes >= 4);
  const titled = bestTopic(about);
  let type = linkType;
  if (titled && titled.weight >= 70) type = titled.type;
  else if (['allergen', 'nutrition', 'dietary'].includes(linkType)) type = linkType; // the link said so (a PDF has no title)
  else if (signals.allergy >= 4 && !looksLikeMenu) type = 'allergen';
  else if (looksLikeMenu) type = 'menu';
  else if (titled && linkType === 'other') type = titled.type;

  const base = { allergen: 100, nutrition: 75, dietary: 70, menu: 60, faq: 40, home: 30, other: 30 }[type] ?? 30;
  // An allergy page needs to actually talk about allergens (a page titled "Allergen" whose content is
  // a photo has nothing for the AI to read); a menu page needs a menu; any other page (a home
  // page, an FAQ) needs a menu on it or several allergy mentions, since single warnings on other
  // pages are picked up for free by the keyword rules.
  const hasContent = ['allergen', 'nutrition', 'dietary'].includes(type) ? looksLikeMenu || signals.allergy >= 2 || signals.allergenNames >= 4
    : type === 'menu' ? looksLikeMenu || signals.allergy > 0
      : looksLikeMenu || signals.allergy >= 3;
  const priority = hasContent ? base + Math.min(signals.allergy, 10) * 3 + Math.min(signals.treeNuts, 10) * 2 : 0;
  return { type, priority, signals, looksLikeMenu };
}

module.exports = {
  normalizeUrl, urlKey, urlHash, sameSite, fileType, htmlToText, htmlMeta, extractLinks, extractMarkdownLinks,
  scoreLink, pageSignals, decodeEntities,
};
