import { useEffect, useRef, useState } from 'react';
import { useAllergens } from './allergens-context.js';
import { DEFAULT_DISTANCE_ID, DISTANCE_OPTIONS } from '../constants/distances.js';

// Filter icon button + dropdown, meant to sit at the end of the search bar.
// Filter choices stay local to the current visit, owned by HomePage.
export default function FilterPanel({ filters, onChange, onClear }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const { allergens, status: allergensStatus } = useAllergens();
  const activeCount = filters.allergies.length + (filters.maxDistanceId !== DEFAULT_DISTANCE_ID ? 1 : 0);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const toggleAllergen = (id) => onChange({
    ...filters,
    allergies: filters.allergies.includes(id) ? filters.allergies.filter((a) => a !== id) : [...filters.allergies, id],
  });

  const setDistance = (id) => onChange({ ...filters, maxDistanceId: id });

  return (
    <div className="filter" ref={rootRef}>
      <button
        className="filter__toggle"
        type="button"
        aria-label="Filter restaurants"
        aria-expanded={open}
        aria-controls="search-filter-panel"
        onClick={() => setOpen((o) => !o)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 6h16M7 12h10M10 18h4" />
        </svg>
        {activeCount > 0 && <span className="filter__badge">{activeCount}</span>}
      </button>

      {open && (
        <div className="filter__panel" id="search-filter-panel">
          <fieldset className="filter__section">
            <legend>Allergies & dietary preferences</legend>
            {allergensStatus === 'loading' && <p className="filter__note">Loading allergies…</p>}
            {allergensStatus === 'error' && <p className="filter__note">Couldn’t load allergies. Refresh to try again.</p>}
            <div className="chips">
              {allergens.map((a) => (
                <label key={a.id} className="chip">
                  <input type="checkbox" checked={filters.allergies.includes(a.id)} onChange={() => toggleAllergen(a.id)} />
                  <span>{a.label}</span>
                </label>
              ))}
            </div>

          </fieldset>

          <fieldset className="filter__section">
            <legend>Distance</legend>
            <p className="filter__note">From your saved location, or the center chosen with “Search this area”.</p>
            <div className="filter__radios">
              {DISTANCE_OPTIONS.map((d) => (
                <label key={d.id} className="filter__radio">
                  <input type="radio" name="filter-distance" checked={filters.maxDistanceId === d.id} onChange={() => setDistance(d.id)} />
                  {d.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="filter__actions">
            <button className="btn btn--ghost" type="button" onClick={onClear}>Clear all</button>
            <button className="btn btn--primary" type="button" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
