import { useContext, useEffect, useMemo, useRef } from 'react';
import { ALLERGENS } from '../../../shared/allergens.mjs';
import { PreferencesContext } from './preferences-context.js';
import UserReviews from './UserReviews.jsx';
import { filterReviewsByAllergies } from '../utils/reviewFilter.js';

const ICONS = {
  pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  directions: 'M4 12l16-8-8 16-2-6-6-2z',
};

function Icon({ name, filled = false }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Stars({ value }) {
  if (value == null) return null;
  const filled = Math.round(value);
  return (
    <span className="stars" role="img" aria-label={`${value} out of 5 stars`}>
      {'★'.repeat(filled)}
      <span className="stars__off">{'★'.repeat(5 - filled)}</span>
    </span>
  );
}

const allergenById = Object.fromEntries(ALLERGENS.map((a) => [a.id, a]));
const allergenLabel = (id) => allergenById[id]?.label ?? id;
const allergenLabels = Object.fromEntries(ALLERGENS.map((a) => [a.id, a.label]));
const NO_ALLERGIES = [];

// Google-Maps-style details sidebar for the selected place. Static text for now.
export default function PlacePanel({ place, isFavorite, onToggleFavorite, onClose }) {
  const panelRef = useRef(null);

  // Reviews follow the allergies saved in Profile / Edit Preferences; empty means no filtering.
  const allergies = useContext(PreferencesContext)?.preferences?.allergies ?? NO_ALLERGIES;
  const visibleReviews = useMemo(
    () => filterReviewsByAllergies(place.reviews, allergies, allergenLabels),
    [place.reviews, allergies],
  );
  const isFiltering = allergies.length > 0;

  // Move focus into the panel when a place is picked, and let Escape close it.
  useEffect(() => {
    panelRef.current?.focus();
  }, [place.id]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // The place's id is its Google place_id, so destination_place_id gives exact directions
  // instead of guessing from the name and address text.
  const destination = place.lat != null && place.lng != null
    ? `${place.lat},${place.lng}`
    : encodeURIComponent(`${place.name}, ${place.address}`);
  const directionsHref = `https://www.google.com/maps/dir/?api=1&destination=${destination}&destination_place_id=${place.id}`;

  return (
    <aside className="place" ref={panelRef} tabIndex={-1} aria-label={`${place.name} details`}>
      <div className="place__head">
        <div>
          <h2>{place.name}</h2>
          <div className="place__meta">
            {place.rating != null ? (
              <>
                <strong>{place.rating.toFixed(1)}</strong>
                <Stars value={place.rating} />
                <span>({place.reviewCount})</span>
              </>
            ) : (
              <span>No ratings yet</span>
            )}
          </div>
          <p className="place__sub">{place.cuisine}{place.price ? ` · ${place.price}` : ''}</p>
        </div>
        <button className="place__close" type="button" aria-label="Close details" onClick={onClose}>×</button>
      </div>

      <div className="place__actions">
        <a className="btn btn--primary" href={directionsHref} target="_blank" rel="noopener noreferrer">
          <Icon name="directions" /> Directions
        </a>
        <button className="btn btn--secondary" type="button" aria-pressed={isFavorite} onClick={onToggleFavorite}>
          <Icon name="heart" filled={isFavorite} /> {isFavorite ? 'Saved' : 'Favorite'}
        </button>
      </div>

      <ul className="place__info">
        {place.address && <li><Icon name="pin" /> {place.address}</li>}
        {place.hours && <li><Icon name="clock" /> {place.hours}</li>}
        {place.phone && <li><Icon name="phone" /> {place.phone}</li>}
      </ul>

      <section className="place__section" aria-labelledby="place-allergens">
        <h3 id="place-allergens">Allergen info</h3>
        {place.accommodates.length > 0 && (
          <div className="tags">
            {place.accommodates.map((id) => (
              <span key={id} className="tag"><span aria-hidden="true">{allergenById[id]?.emoji}</span> {allergenLabel(id)}</span>
            ))}
          </div>
        )}
        <p className="place__note">{place.notes}</p>
      </section>

      <section className="place__section" aria-labelledby="place-reviews">
        <h3 id="place-reviews">Google Reviews</h3>
        {isFiltering && place.reviews.length > 0 && (
          <p className="place__filter-note">
            Showing {visibleReviews.length} of {place.reviews.length} reviews that match your allergy preferences ({allergies.map(allergenLabel).join(', ')}).
          </p>
        )}
        {visibleReviews.length > 0 ? (
          <ul className="reviews">
            {visibleReviews.map((r) => (
              <li key={r.id} className="review">
                <div className="review__top">
                  <strong>{r.author}</strong>
                  <span>{r.date}</span>
                </div>
                <Stars value={r.rating} />
                {r.avoids.length > 0 && (
                  <p className="review__avoids">Avoids: {r.avoids.map(allergenLabel).join(', ')}</p>
                )}
                <p>{r.text}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="place__note">
            {place.reviews.length > 0
              ? 'No reviews match your allergy preferences.'
              : place.detailsLoaded ? 'No reviews yet.' : 'Loading reviews…'}
          </p>
        )}
      </section>

      <UserReviews key={place.id} placeId={place.id} />
    </aside>
  );
}
