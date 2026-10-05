import { useContext, useMemo, useState } from 'react';
import FilterPanel from '../components/FilterPanel.jsx';
import { useAuth } from '../components/auth-context.js';
import Logo from '../components/Logo.jsx';
import MapView from '../components/MapView.jsx';
import NavMenu from '../components/NavMenu.jsx';
import PlacePanel from '../components/PlacePanel.jsx';
import { PreferencesContext } from '../components/preferences-context.js';
import { useToast } from '../components/toast-context.js';
import { navigate } from '../router/navigation.js';
import { DEFAULT_DISTANCE_ID, DISTANCE_OPTIONS } from '../constants/distances.js';

const EMPTY_FILTERS = { allergies: [], maxDistanceId: DEFAULT_DISTANCE_ID };

export default function HomePage() {
  const toast = useToast();
  const { logout } = useAuth();
  const { preferences } = useContext(PreferencesContext);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [favorites, setFavorites] = useState(() => new Set());
  const [restaurants, setRestaurants] = useState([]);
  // Start each visit with the account's saved allergies. Filter edits stay local
  // so changing or clearing a search doesn't overwrite account preferences.
  const [filters, setFilters] = useState(() => ({
    ...EMPTY_FILTERS,
    allergies: [...(preferences?.allergies ?? [])],
  }));
  const [mapStatus, setMapStatus] = useState('loading');
  const [searchRequest, setSearchRequest] = useState({ query: '' });
  const locationAddress = preferences?.locationType === 'city'
    ? `${preferences.city}, ${preferences.state}, USA`
    : preferences?.zip ? `${preferences.zip}, USA` : '';

  const maxDistance = DISTANCE_OPTIONS.find((d) => d.id === filters.maxDistanceId)?.maxMiles ?? 10;

  // Allergen data will come from our restaurant database; radius is enforced by MapView.
  const places = useMemo(
    () => restaurants.filter((p) =>
      (filters.allergies.length === 0 || filters.allergies.every((a) => p.accommodates.includes(a)))),
    [restaurants, filters.allergies],
  );

  const selected = places.find((p) => p.id === selectedId) ?? null;

  const onSearch = (e) => {
    e.preventDefault();
    setSearchRequest({ query: query.trim() });
    setSelectedId(null);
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
      <MapView selectedId={selected?.id ?? null} onSelect={setSelectedId} onPlacesChange={setRestaurants} visibleIds={places.map((p) => p.id)} onStatusChange={setMapStatus} locationAddress={locationAddress} searchRequest={searchRequest} radiusMiles={maxDistance} />

      {selected ? (
        <PlacePanel
          place={selected}
          isFavorite={favorites.has(selected.id)}
          onToggleFavorite={() => toggleFavorite(selected.id)}
          onClose={() => setSelectedId(null)}
        />
      ) : (
        <aside className="place results" aria-label="Restaurant results">
          <h2>Nearby restaurants</h2>
          <p className="results__summary" role="status">
            {mapStatus === 'loading' ? 'Finding restaurants nearby…' : `${places.length} restaurant${places.length === 1 ? '' : 's'} within ${maxDistance} miles`}
          </p>
          {mapStatus === 'error' ? (
            <p className="place__note" role="alert">Restaurants couldn’t load. Please try searching again.</p>
          ) : mapStatus !== 'loading' && places.length === 0 ? (
            <p className="place__note">{restaurants.length ? 'No restaurants match your filters. Try changing them.' : 'No restaurants found for this search or area.'}</p>
          ) : null}
          <ul className="results__list">
            {places.map((place) => (
              <li key={place.id}>
                <button className="results__card" type="button" onClick={() => setSelectedId(place.id)}>
                  <span className="results__name">{place.name}</span>
                  <span className="results__meta">{place.rating != null ? `★ ${place.rating.toFixed(1)} (${place.reviewCount} reviews)` : 'No ratings yet'}</span>
                  <span className="results__meta">{place.cuisine}{place.price ? ` · ${place.price}` : ''}</span>
                  <span className="results__address">{place.address}</span>
                  <span className="results__link">View restaurant →</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      )}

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
            onChange={(e) => {
              const value = e.target.value;
              setQuery(value);
              if (!value.trim()) {
                setSearchRequest({ query: '' });
                setSelectedId(null);
              }
            }}
          />
          <FilterPanel filters={filters} onChange={setFilters} onClear={() => setFilters(EMPTY_FILTERS)} />
          <button className="btn btn--primary" type="submit">Search</button>
        </form>

        <NavMenu onSignOut={onSignOut} />
      </header>
    </div>
  );
}
