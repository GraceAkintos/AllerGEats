// Verified reports or validated explicit menu claims support matches. Missing ingredients do not.

import { allergenStatus, safeAllergies } from './verification.js';
import { supportedDishCount } from '../../../shared/menu-analysis.mjs';

export const MIN_CLEAR_DISHES = 1; // at least one dish explicitly supports every unanswered preference

const HIDDEN = { show: false, tier: 'hidden', clearDishes: 0 };

// Unanswered preferences remain discoverable, without being presented as supported matches.
// → { show, tier: 'all' | 'verified' | 'menu' | 'confirmation' | 'hidden', clearDishes }
export function allergyMatch(place, allergies, menu) {
  if (allergies.length === 0) return { show: true, tier: 'all', clearDishes: 0 };
  const statuses = allergies.map((id) => [id, allergenStatus(place, id)]);
  if (statuses.some(([, status]) => status === 'unsafe')) return HIDDEN;
  const unanswered = statuses.filter(([, status]) => status !== 'safe').map(([id]) => id);
  if (unanswered.length === 0) return { show: true, tier: 'verified', clearDishes: 0 };
  const clearDishes = supportedDishCount(menu, unanswered, allergies);
  return clearDishes >= MIN_CLEAR_DISHES ? { show: true, tier: 'menu', clearDishes }
    : { show: true, tier: 'confirmation', clearDishes: 0 };
}

const TIER_ORDER = { all: 0, verified: 0, menu: 1, confirmation: 2, hidden: 3 };

export function compareAllergyMatches(a, b, matches, allergies) {
  return TIER_ORDER[matches.get(a.id).tier] - TIER_ORDER[matches.get(b.id).tier] ||
    safeAllergies(b, allergies).length - safeAllergies(a, allergies).length ||
    (a.distanceMiles ?? 1e9) - (b.distanceMiles ?? 1e9);
}
