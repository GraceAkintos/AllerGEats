import { useEffect, useRef } from 'react';
import AllergenBadges from './AllergenBadges.jsx';
import PossibleMatchTag from './PossibleMatchTag.jsx';
import NeedsConfirmationTag from './NeedsConfirmationTag.jsx';
import VerifiedTag from './VerifiedTag.jsx';

// The results list beside the map (replaced by the details panel while a restaurant is selected).
// Hovering a card highlights its pin, and hovering a pin highlights its card.
const NO_MATCHES = new Map();
const GROUPS = {
  verified: { title: 'Restaurant verified', note: 'Approved restaurant answers support your selected preferences.' },
  menu: { title: 'Menu options found', note: 'Explicit menu claims support your selections. Confirm preparation with staff.' },
  confirmation: { title: 'Needs confirmation', note: 'These restaurants are shown for discovery. Available information does not establish a match for all your selections.' },
};

export default function RestaurantList({ places, total, allergies, status, radiusMiles, hoveredId, onSelect, onHover, matches = NO_MATCHES }) {
  const listRef = useRef(null);

  // Bring the card for a hovered pin into view.
  useEffect(() => {
    if (!hoveredId) return;
    listRef.current?.querySelector(`[data-id="${CSS.escape(hoveredId)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [hoveredId]);

  const count = places.length;
  return (
    <aside className="place results" aria-label="Restaurant results">
      <h2>Nearby restaurants</h2>
      <p className="results__summary" role="status">
        {status === 'loading' ? 'Finding restaurants nearby…' : `${count} restaurant${count === 1 ? '' : 's'} within ${radiusMiles} miles`}
      </p>
      {status === 'error' ? (
        <p className="place__note" role="alert">Restaurants couldn’t load. Please try searching again.</p>
      ) : status !== 'loading' && status !== 'analyzing' && status !== 'waiting' && count === 0 ? (
        <p className="place__note">{total ? 'No restaurants match your filters. Try changing them.' : 'No restaurants found for this search or area.'}</p>
      ) : null}
      <ul className="results__list" ref={listRef}>
        {places.map((place, index) => {
          const match = matches.get(place.id);
          const group = allergies.length > 0 && GROUPS[match?.tier];
          const startsGroup = group && (index === 0 || matches.get(places[index - 1].id)?.tier !== match.tier);
          return (
          <li key={place.id}>
            {startsGroup && <div className="results__group">
              <h3>{group.title}</h3>
              <p>{group.note}</p>
            </div>}
            <button
              className={`results__card${place.id === hoveredId ? ' is-hovered' : ''}`}
              type="button"
              data-id={place.id}
              onClick={() => onSelect(place.id)}
              onMouseEnter={() => onHover(place.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(place.id)}
              onBlur={() => onHover(null)}
            >
              <span className="results__row">
                <span className="results__name">{place.name}</span>
                {place.distanceMiles != null && <span className="results__distance">{place.distanceMiles.toFixed(1)} mi</span>}
              </span>
              <span className="results__meta">{place.rating != null ? `★ ${place.rating.toFixed(1)} (${place.reviewCount} reviews)` : 'No ratings yet'}</span>
              <span className="results__meta">{place.cuisine}{place.price ? ` · ${place.price}` : ''}</span>
              <span className="results__address">{place.address}</span>
              {place.verification && (allergies.length === 0 || match?.tier === 'verified') && <VerifiedTag />}
              {match?.tier === 'menu' && <PossibleMatchTag dishes={match.clearDishes} />}
              {match?.tier === 'confirmation' && <NeedsConfirmationTag />}
              <AllergenBadges place={place} allergies={allergies} />
              <span className="results__link">View restaurant →</span>
            </button>
          </li>
          );
        })}
      </ul>
    </aside>
  );
}
