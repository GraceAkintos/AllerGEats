import { ALLERGENS } from '../../../shared/allergens.mjs';
import { ACCOMMODATION_CODES as CODES, ACCOMMODATION_NAMES as NAMES } from '../constants/accommodations.js';

const ORDER = ALLERGENS.map((a) => a.id);

// What a restaurant accommodates, as small badges. The user's own allergies get a ✓ and are
// highlighted; if the user has exactly one allergy and it's covered, it's spelled out instead.
export default function AllergenBadges({ accommodates, allergies, className = '' }) {
  if (accommodates.length === 0) return null;
  if (allergies.length === 1 && accommodates.includes(allergies[0])) {
    return <span className={`badges ${className}`}><span className="badge is-match">✓ {NAMES[allergies[0]]}</span></span>;
  }
  const ids = [...accommodates].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return (
    <span className={`badges ${className}`}>
      {ids.map((id) => {
        const match = allergies.includes(id);
        return (
          <span key={id} className={`badge${match ? ' is-match' : ''}`} title={NAMES[id]}>
            {match && '✓ '}{CODES[id] ?? id}
          </span>
        );
      })}
    </span>
  );
}
