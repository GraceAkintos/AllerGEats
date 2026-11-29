import { useEffect, useState } from 'react';
import { fetchWebsiteAllergyInfo } from './crawler.js';

const POLL_MS = 20000;
const MAX_POLLS = 18; // about six minutes; a crawl usually takes one to five

// What the site crawler found on a restaurant's own website (see server/crawl-routes.js publicAllergyInfo).
// Returns { info, checking }: info is null while loading, when there's nothing, or if it couldn't be loaded
// (it's optional extra information). While the crawler is reading the website, checking is true and this
// asks again every 20 seconds, so the panel fills in by itself.
export function useWebsiteAllergyInfo(placeId) {
  const [result, setResult] = useState({ placeId: null, info: null, checking: false });
  useEffect(() => {
    let cancelled = false;
    let timer;
    let polls = 0;
    const load = () => fetchWebsiteAllergyInfo(placeId)
      .then(({ info, checking }) => {
        if (cancelled) return;
        const keepChecking = checking && polls < MAX_POLLS;
        setResult({ placeId, info, checking: keepChecking });
        if (keepChecking) { polls += 1; timer = setTimeout(load, POLL_MS); }
      })
      .catch(() => { if (!cancelled) setResult({ placeId, info: null, checking: false }); });
    load();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [placeId]);
  // Never show the previous restaurant's information while the next one loads.
  return result.placeId === placeId ? result : { info: null, checking: false };
}
