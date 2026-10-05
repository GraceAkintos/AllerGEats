import { useEffect, useRef, useState } from 'react';
import { ALLERGENS } from '../../../shared/allergens.mjs';
import { ACCOMMODATION_NAMES } from '../constants/accommodations.js';
import UserReviews from './UserReviews.jsx';

const ICONS = {
  pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  directions: 'M4 12l16-8-8 16-2-6-6-2z',
  check: 'M5 12l5 5 9-10',
  unknown: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6M12 17h.01',
  warning: 'M12 3l10 18H2L12 3zM12 10v4M12 17.5h.01',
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

// Restaurant information and links for the selected Google place. It replaces the results list
// beside the map (← goes back to it). On phones it's a bottom sheet: drag the handle up to expand
// it, down to shrink or close it.
export default function PlacePanel({ place, allergies, isFavorite, onToggleFavorite, onClose }) {
  const panelRef = useRef(null);
  const dragRef = useRef(null); // { startY } while the sheet's handle is being dragged
  const [expanded, setExpanded] = useState(false);
  const [dragY, setDragY] = useState(0);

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

  const onHandleDown = (e) => {
    dragRef.current = { startY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onHandleMove = (e) => {
    if (dragRef.current) setDragY(e.clientY - dragRef.current.startY);
  };
  const onHandleUp = () => {
    if (!dragRef.current) return;
    const dy = dragY;
    dragRef.current = null;
    setDragY(0);
    if (Math.abs(dy) < 8) setExpanded((x) => !x); // a tap toggles
    else if (dy < -50) setExpanded(true);
    else if (dy > 60) {
      if (expanded) setExpanded(false);
      else onClose();
    }
  };

  // The place's id is its Google place_id, so destination_place_id gives exact directions
  // instead of guessing from the name and address text.
  const destination = place.lat != null && place.lng != null
    ? `${place.lat},${place.lng}`
    : encodeURIComponent(`${place.name}, ${place.address}`);
  const directionsHref = `https://www.google.com/maps/dir/?api=1&destination=${destination}&destination_place_id=${place.id}`;

  const reviewsHref = place.googleReviewsUrl
    ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.name}, ${place.address}`)}&query_place_id=${encodeURIComponent(place.id)}`;

  // The user's own allergies first (each confirmed or not), then anything else the restaurant offers.
  const others = place.accommodates.filter((id) => !allergies.includes(id));

  return (
    <aside
      className={`place${expanded ? ' is-expanded' : ''}`}
      ref={panelRef}
      tabIndex={-1}
      aria-label={`${place.name} details`}
      // While dragging down, the sheet follows the finger; dragging up just expands it on release.
      style={dragY > 0 ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined}
    >
      <div
        className="place__handle"
        role="button"
        tabIndex={0}
        aria-label={expanded ? 'Shrink details' : 'Expand details'}
        onPointerDown={onHandleDown}
        onPointerMove={onHandleMove}
        onPointerUp={onHandleUp}
        onPointerCancel={onHandleUp}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded((x) => !x); } }}
      />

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
            {place.price && <span>· {place.price}</span>}
            {place.distanceMiles != null && <span>· {place.distanceMiles.toFixed(1)} mi</span>}
          </div>
          <p className="place__sub">
            {place.cuisine}
            {place.hours && <> · <span className={place.hours === 'Open now' ? 'place__open' : 'place__closed'}>{place.hours}</span></>}
          </p>
        </div>
        <button className="place__close" type="button" aria-label="Back to restaurant results" onClick={onClose}>←</button>
      </div>

      <div className="place__actions">
        <a className="btn btn--primary" href={directionsHref} target="_blank" rel="noopener noreferrer">
          <Icon name="directions" /> Directions
        </a>
        <button className="btn btn--secondary" type="button" aria-pressed={isFavorite} onClick={onToggleFavorite}>
          <Icon name="heart" filled={isFavorite} /> {isFavorite ? 'Saved' : 'Favorite'}
        </button>
      </div>

      <section className="place__section" aria-labelledby="place-allergens">
        <h3 id="place-allergens">Allergy options</h3>
        {allergies.length === 0 && place.accommodates.length === 0 ? (
          <p className="place__note">No allergy information for this restaurant yet.</p>
        ) : (
          <ul className="place__allergies">
            {allergies.map((id) => {
              const ok = place.accommodates.includes(id);
              return (
                <li key={id} className={ok ? 'is-ok' : 'is-unknown'}>
                  <Icon name={ok ? 'check' : 'unknown'} />
                  {ok ? ACCOMMODATION_NAMES[id] ?? allergenLabel(id) : `${allergenLabel(id)}: not confirmed`}
                </li>
              );
            })}
            {others.map((id) => (
              <li key={id} className="is-other"><Icon name="check" /> {ACCOMMODATION_NAMES[id] ?? allergenLabel(id)}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="place__section place__caution" aria-labelledby="place-cross">
        <h3 id="place-cross"><Icon name="warning" /> Cross-contamination</h3>
        <p className="place__note">{place.notes}</p>
      </section>

      <ul className="place__info">
        {place.address && <li><Icon name="pin" /> {place.address}</li>}
        {place.phone && <li><Icon name="phone" /> {place.phone}</li>}
      </ul>

      <section className="place__section" aria-labelledby="place-reviews">
        <h3 id="place-reviews">Google Reviews</h3>
        <p className="place__note">Read this restaurant’s reviews on Google Maps.</p>
        <a className="btn btn--secondary" href={reviewsHref} target="_blank" rel="noopener noreferrer">
          View reviews on Google Maps ↗
        </a>
      </section>

      <UserReviews key={place.id} placeId={place.id} />
    </aside>
  );
}
