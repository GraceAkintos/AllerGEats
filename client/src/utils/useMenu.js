import { useMenus } from './useMenus.js';

export function useMenu(placeId) {
  const { menus, preparations } = useMenus([placeId]);
  return { menu: menus.has(placeId) ? menus.get(placeId) : undefined,
    preparation: preparations.get(placeId) };
}
