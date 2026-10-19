import { useEffect, useState } from 'react';
import { fetchMenu } from './menus.js';

// The scraped menu for one restaurant: undefined while loading, null when we have none.
export function useMenu(placeId) {
  const [loaded, setLoaded] = useState({ placeId: null, menu: undefined });

  useEffect(() => {
    let cancelled = false;
    fetchMenu(placeId)
      .then((menu) => { if (!cancelled) setLoaded({ placeId, menu }); })
      .catch((error) => {
        console.error(error);
        if (!cancelled) setLoaded({ placeId, menu: null });
      });
    return () => { cancelled = true; };
  }, [placeId]);

  // Ignore a menu still showing from the previously selected restaurant.
  return loaded.placeId === placeId ? loaded.menu : undefined;
}
