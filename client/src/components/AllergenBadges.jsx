import { useAllergens } from './allergens-context.js';
import { accommodationName, allergenCode } from '../constants/allergenDisplay.js';

// What a restaurant accommodates, as small badges. The user's own allergies get a ✓ and are
// highlighted; if the user has exactly one allergy and it's covered, it's spelled out instead.
export default function AllergenBadges({ accommodates, allergies, className = '' }) {
  const { allergens, labelFor } = useAllergens();
  if (accommodates.length === 0) return null;
  if (allergies.length === 1 && accommodates.includes(allergies[0])) {
    const id = allergies[0];
    return <span className={`badges ${className}`}><span className="badge is-match">✓ {accommodationName(id, labelFor(id))}</span></span>;
  }
  // Same order as the allergens list everywhere else; anything not in it goes last.
  const rank = (id) => {
    const i = allergens.findIndex((a) => a.id === id);
    return i === -1 ? allergens.length : i;
  };
  const ids = [...accommodates].sort((a, b) => rank(a) - rank(b));
  return (
    <span className={`badges ${className}`}>
      {ids.map((id) => {
        const match = allergies.includes(id);
        return (
          <span key={id} className={`badge${match ? ' is-match' : ''}`} title={accommodationName(id, labelFor(id))}>
            {match && '✓ '}{allergenCode(id, labelFor(id))}
          </span>
        );
      })}
    </span>
  );
}
