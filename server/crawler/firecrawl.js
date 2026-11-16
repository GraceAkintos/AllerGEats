// The crawler's Firecrawl calls. Same API and key as the menu scraper (scripts/scrapeMenus.js),
// with one addition: every request gives up after a set time, so a stalled connection can't hang a
// crawl that runs inside the server.
const SCRAPE_GAP_MS = 6500; // free plan allows 10 scrapes a minute
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let lastScrapeAt = 0;

// POST /v2/scrape. `body.timeout` is how long Firecrawl itself may take; we wait a little longer.
async function scrape(body) {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) throw new Error('FIRECRAWL_API_KEY is missing from server/.env');
  await sleep(Math.max(0, lastScrapeAt + SCRAPE_GAP_MS - Date.now()));
  for (let attempt = 1; ; attempt += 1) {
    lastScrapeAt = Date.now();
    let res;
    try {
      res = await fetch('https://api.firecrawl.dev/v2/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout((body.timeout ?? 60000) + 30000),
      });
    } catch (error) {
      throw new Error(error.name === 'TimeoutError' ? 'Firecrawl did not answer in time' : `Firecrawl request failed: ${error.cause?.code ?? error.message}`);
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 && attempt < 4) { // rate limited
      await sleep(15000);
      continue;
    }
    if (res.status === 402) throw new Error('Firecrawl: out of credits');
    if (!res.ok || data.success === false) throw new Error(`Firecrawl scrape: ${data.error ?? res.status}`);
    return data.data ?? {};
  }
}

// Credits left on the Firecrawl account, or null if that can't be found out.
async function remainingCredits() {
  try {
    const res = await fetch('https://api.firecrawl.dev/v2/team/credit-usage', {
      headers: { Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}` },
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    return data.data?.remainingCredits ?? null;
  } catch {
    return null;
  }
}

module.exports = { scrape, remainingCredits };
