import { useAllergens } from './allergens-context.js';
import { allergenCode } from '../constants/allergenDisplay.js';
import { allergenStatus, badgeAllergies } from '../utils/verification.js';

const MARK = { safe: '✓', unsafe: '✕' };
const STATUS_TEXT = { safe: 'safe', unsafe: 'not safe' };

// The restaurant's verified answers as small badges: green ✓ for safe, red ✕ for not safe. Shows
// the user's own allergies (or every answered allergen if they haven't picked any); allergens
// the restaurant hasn't answered get no badge.
export default function AllergenBadges({ place, allergies, className = '' }) {
  const { allergens, labelFor } = useAllergens();
  const ids = badgeAllergies(place, allergies);
  if (ids.length === 0) return null;
  // Same order as the allergens list everywhere else; anything not in it goes last.
  const rank = (id) => {
    const i = allergens.findIndex((a) => a.id === id);
    return i === -1 ? allergens.length : i;
  };
  return (
    <span className={`badges ${className}`}>
      {[...ids].sort((a, b) => rank(a) - rank(b)).map((id) => {
        const status = allergenStatus(place, id);
        const text = `${labelFor(id)}: ${STATUS_TEXT[status]}, verified by restaurant`;
        return (
          <span key={id} className={`badge is-${status}`} title={text} aria-label={text}>
            {MARK[status]} {allergenCode(id, labelFor(id))}
          </span>
        );
      })}
    </span>
  );
}
