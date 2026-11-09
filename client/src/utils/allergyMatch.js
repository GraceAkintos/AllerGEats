// Decides whether a restaurant passes the allergy filter, using the data we already have:
//   1. verified   every selected allergy is "safe" in the restaurant's approved verification
//   2. menu       no verification yet, but the scraped menu has enough dishes that don't mention
//                 the selected allergies. This is only a "possible match": menus leave out sauces,
//                 oils and shared equipment, so it is never shown as safe.
//   hidden        the restaurant reported "not safe" for one of the allergies, or there is nothing to go on
// With no allergies selected every restaurant shows.

import { allergenStatus } from './verification.js';
import { isMenuFresh, mentionedAllergies } from './menus.js';

export const MIN_CLEAR_DISHES = 3; // dishes that must not mention the allergies for a "possible match"

const HIDDEN = { show: false, tier: 'hidden', clearDishes: 0 };

// How many of the menu's dishes don't mention any of these allergies (0 without a usable menu).
export function clearDishCount(menu, allergyIds, labelFor) {
  if (!menu || !isMenuFresh(menu) || !Array.isArray(menu.items)) return 0;
  return menu.items.filter((item) => mentionedAllergies(item, allergyIds, labelFor).length === 0).length;
}

// Is this restaurant's menu worth fetching for the filter? Only when some selected allergy
// hasn't been answered by the restaurant and none was answered "not safe".
export function needsMenu(place, allergies) {
  const statuses = allergies.map((id) => allergenStatus(place, id));
  return statuses.includes('unverified') && !statuses.includes('unsafe');
}

// → { show, tier: 'all' | 'verified' | 'menu' | 'hidden', clearDishes }
export function allergyMatch(place, allergies, menu, labelFor) {
  if (allergies.length === 0) return { show: true, tier: 'all', clearDishes: 0 };
  const statuses = allergies.map((id) => [id, allergenStatus(place, id)]);
  if (statuses.some(([, status]) => status === 'unsafe')) return HIDDEN;
  const unanswered = statuses.filter(([, status]) => status !== 'safe').map(([id]) => id);
  if (unanswered.length === 0) return { show: true, tier: 'verified', clearDishes: 0 };
  const clearDishes = clearDishCount(menu, unanswered, labelFor);
  return clearDishes >= MIN_CLEAR_DISHES ? { show: true, tier: 'menu', clearDishes } : HIDDEN;
}
