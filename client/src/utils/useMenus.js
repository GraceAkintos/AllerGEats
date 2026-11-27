import { useEffect, useSyncExternalStore } from 'react';
import { isMenuPreparing, menuStore } from './menuStore.js';

export function useMenus(placeIds) {
  const { menus, preparations } = useSyncExternalStore(menuStore.subscribe, menuStore.getSnapshot);
  const key = placeIds.join('|');
  useEffect(() => {
    const ids = key ? key.split('|') : [];
    // track() can be called after the initial read, once the map search queues preparation.
    const refresh = () => { void menuStore.refreshNeeded(ids); };
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, [key]);
  return { menus, preparations,
    loading: placeIds.some((id) => !menus.has(id)),
    waitingForBudget: placeIds.some((id) => ['waiting_for_budget', 'budget_setup_required'].includes(preparations.get(id)?.status)),
    preparing: placeIds.some((id) => isMenuPreparing(preparations.get(id))),
  };
}
