// One scheduler per backend process spaces request starts, including retries.
const SCRAPE_GAP_MS = 6500;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createFirecrawlClient({ fetchImpl = (...args) => fetch(...args), wait = sleep,
  now = Date.now, gapMs = SCRAPE_GAP_MS, apiKey = () => process.env.FIRECRAWL_API_KEY } = {}) {
  let turns = Promise.resolve();
  let nextStart = 0;
  function reserveStart() {
    const turn = turns.then(async () => {
      await wait(Math.max(0, nextStart - now()));
      nextStart = now() + gapMs;
    });
    turns = turn.catch(() => {});
    return turn;
  }
  async function request(endpoint, body) {
    const key = apiKey();
    if (!key) throw new Error('FIRECRAWL_API_KEY is missing from server/.env');
    for (let attempt = 1; ; attempt += 1) {
      await reserveStart();
      let res;
      try {
        res = await fetchImpl(`https://api.firecrawl.dev/v2/${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout((body.timeout ?? 60000) + 30000),
        });
      } catch (error) {
        throw new Error(error.name === 'TimeoutError' ? 'Firecrawl did not answer in time' : `Firecrawl request failed: ${error.cause?.code ?? error.message}`);
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 429 && attempt < 4) {
        await wait(15000);
        continue;
      }
      if (res.status === 402) throw new Error('Firecrawl: out of credits');
      if (!res.ok || data.success === false) throw new Error(`Firecrawl ${endpoint}: ${data.error ?? res.status}`);
      return data;
    }
  }
  return { request, scrape: async (body) => {
    const data = await request('scrape', body);
    return data.data ?? {};
  } };
}

const sharedClient = createFirecrawlClient();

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

module.exports = { ...sharedClient, remainingCredits, createFirecrawlClient };
