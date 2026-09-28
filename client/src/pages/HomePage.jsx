import { useMemo, useState } from 'react';
import FilterPanel from '../components/FilterPanel.jsx';
import { useAuth } from '../components/auth-context.js';
import Logo from '../components/Logo.jsx';
import MapView from '../components/MapView.jsx';
import NavMenu from '../components/NavMenu.jsx';
import PlacePanel from '../components/PlacePanel.jsx';
import { useToast } from '../components/toast-context.js';
import { navigate } from '../router/navigation.js';
import { DISTANCE_OPTIONS } from '../constants/distances.js';

const EMPTY_FILTERS = { allergies: [], maxDistanceId: 'any' };

export default function HomePage() {
  const toast = useToast();
  const { logout } = useAuth();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [favorites, setFavorites] = useState(() => new Set());
  const [restaurants, setRestaurants] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const maxDistance = DISTANCE_OPTIONS.find((d) => d.id === filters.maxDistanceId)?.maxMiles ?? null;

  // Restaurants now come live from Google (see MapView/src/utils/googlePlaces.js) instead of the
  // placeholder PLACES list, so they don't have distanceMiles yet and accommodates is always empty
  // until restaurants are matched to our own allergen data. Until then: a restaurant with no known
  // distance always passes the distance filter (rather than being silently hidden), and the allergy
  // filter will correctly show zero matches whenever an allergen is selected.
  const places = useMemo(
    () => restaurants.filter((p) =>
      (filters.allergies.length === 0 || filters.allergies.every((a) => p.accommodates.includes(a))) &&
      (maxDistance === null || p.distanceMiles == null || p.distanceMiles <= maxDistance)),
    [restaurants, filters.allergies, maxDistance],
  );

  // Looked up from the full list, not the filtered one: every pin on the map stays clickable even
  // if the filters would otherwise hide it, since MapView isn't told about the filters (yet).
  const selected = restaurants.find((p) => p.id === selectedId) ?? null;

  const onSearch = (e) => {
    e.preventDefault();
    // No Places API text search yet: this will search restaurants once that's connected.
  };

  const toggleFavorite = (id) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const onSignOut = async () => {
    try {
      await logout();
      toast.success('Signed out');
      navigate('/login');
    } catch (error) { toast.error(error.message); }
  };

  return (
    <div className="home">
      <MapView selectedId={selectedId} onSelect={setSelectedId} onPlacesChange={setRestaurants} />

      {selected && (
        <PlacePanel
          place={selected}
          isFavorite={favorites.has(selected.id)}
          onToggleFavorite={() => toggleFavorite(selected.id)}
          onClose={() => setSelectedId(null)}
        />
      )}

      {restaurants.length > 0 && places.length === 0 && <p className="home__empty">No restaurants match your filters.</p>}

      <header className="home__bar">
        <div className="home__brand"><Logo /></div>

        <form className="search" role="search" onSubmit={onSearch}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            type="search"
            name="q"
            aria-label="Search restaurants"
            placeholder="Search restaurants or places"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <FilterPanel filters={filters} onChange={setFilters} onClear={() => setFilters(EMPTY_FILTERS)} />
          <button className="btn btn--primary" type="submit">Search</button>
        </form>

        <NavMenu onSignOut={onSignOut} />
      </header>
    </div>
  );
}
