import { useEffect, useMemo, useState } from 'react';
import { fetchMenu } from './menus.js';

// Menus already fetched this session (place id -> menu, or null when there isn't one), so
// changing filters doesn't fetch the same menu again. Only a few are requested at a time.
const cache = new Map();
const pending = new Set();
const MAX_AT_ONCE = 4;

// Fetches the menus for these restaurants. Returns { menus, loading }: menus is a Map of the
// ones fetched so far (new object each time more arrive), loading is true until all are in.
export function useMenus(placeIds) {
  const [version, setVersion] = useState(0);
  const key = placeIds.join('|');

  useEffect(() => {
    let cancelled = false;
    const queue = placeIds.filter((id) => !cache.has(id) && !pending.has(id));
    queue.forEach((id) => pending.add(id));

    const worker = async () => {
      while (queue.length > 0) {
        const id = queue.shift();
        try {
          cache.set(id, await fetchMenu(id));
        } catch (error) {
          console.error(error);
          cache.set(id, null);
        }
        pending.delete(id);
        if (!cancelled) setVersion((v) => v + 1);
      }
    };
    Array.from({ length: Math.min(MAX_AT_ONCE, queue.length) }, worker);
    return () => { cancelled = true; };
    // placeIds is represented by key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const menus = useMemo(() => new Map(cache), [version, key]);
  return { menus, loading: placeIds.some((id) => !cache.has(id)) };
}
