import { useContext, useMemo, useState } from 'react';
import FilterPanel from '../components/FilterPanel.jsx';
import { useAllergens } from '../components/allergens-context.js';
import { useAuth } from '../components/auth-context.js';
import Logo from '../components/Logo.jsx';
import MapView from '../components/MapView.jsx';
import NavMenu from '../components/NavMenu.jsx';
import PlacePanel from '../components/PlacePanel.jsx';
import { PreferencesContext } from '../components/preferences-context.js';
import RestaurantList from '../components/RestaurantList.jsx';
import { useToast } from '../components/toast-context.js';
import { navigate } from '../router/navigation.js';
import { useFavorites } from '../utils/useFavorites.js';
import { DEFAULT_DISTANCE_ID, DISTANCE_OPTIONS } from '../constants/distances.js';
import { allergyMatch, needsMenu } from '../utils/allergyMatch.js';
import { useMenus } from '../utils/useMenus.js';
import { safeAllergies } from '../utils/verification.js';

const EMPTY_FILTERS = { allergies: [], maxDistanceId: DEFAULT_DISTANCE_ID };

export default function HomePage() {
  const toast = useToast();
  const { user, logout } = useAuth();
  const { preferences } = useContext(PreferencesContext);
  const { labelFor } = useAllergens();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);
  const { isFavorite, toggleFavorite: toggleSaved } = useFavorites(user.id);
  const [restaurants, setRestaurants] = useState([]);
  // Start each visit with the account's saved allergies. Filter edits stay local
  // so changing or clearing a search doesn't overwrite account preferences.
  const [filters, setFilters] = useState(() => ({
    ...EMPTY_FILTERS,
    allergies: [...(preferences?.allergies ?? [])],
  }));
  const [mapStatus, setMapStatus] = useState('loading');
  // `id` changes on every submission, so searching the same text again still fetches fresh results.
  const [searchRequest, setSearchRequest] = useState({ query: '', id: 0 });
  const locationAddress = preferences?.locationType === 'city'
    ? `${preferences.city}, ${preferences.state}, USA`
    : preferences?.zip ? `${preferences.zip}, USA` : '';

  const maxDistance = DISTANCE_OPTIONS.find((d) => d.id === filters.maxDistanceId)?.maxMiles ?? 10;

  // Allergen data comes from restaurant verifications in our database; radius is enforced by MapView.
  // With allergies picked, a restaurant shows when it is verified safe for all of them, or has no
  // verification but a menu with dishes that don't mention them (a "possible match", see
  // utils/allergyMatch.js). Verified first, then best allergy matches, then nearest.
  const menuIds = useMemo(
    () => (filters.allergies.length ? restaurants.filter((p) => needsMenu(p, filters.allergies)).map((p) => p.id) : []),
    [restaurants, filters.allergies],
  );
  const { menus, loading: menusLoading } = useMenus(menuIds);
  const matches = useMemo(
    () => new Map(restaurants.map((p) => [p.id, allergyMatch(p, filters.allergies, menus.get(p.id), labelFor)])),
    [restaurants, filters.allergies, menus, labelFor],
  );
  const places = useMemo(
    () => restaurants
      .filter((p) => matches.get(p.id)?.show)
      .sort((a, b) =>
        (matches.get(a.id).tier === 'menu') - (matches.get(b.id).tier === 'menu') ||
        safeAllergies(b, filters.allergies).length - safeAllergies(a, filters.allergies).length ||
        (a.distanceMiles ?? 1e9) - (b.distanceMiles ?? 1e9)),
    [restaurants, matches, filters.allergies],
  );
  const possibleMatches = useMemo(
    () => new Map([...matches].filter(([, m]) => m.tier === 'menu').map(([id, m]) => [id, m.clearDishes])),
    [matches],
  );
  const visibleIds = useMemo(() => places.map((p) => p.id), [places]);

  const selected = places.find((p) => p.id === selectedId) ?? null;

  const onSearch = (e) => {
    e.preventDefault();
    setSearchRequest((prev) => ({ query: query.trim(), id: prev.id + 1 }));
    setSelectedId(null);
  };

  const toggleFavorite = (place) => {
    toast.success(toggleSaved(place) ? 'Added to favorites' : 'Removed from favorites');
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
      <MapView
        selectedId={selected?.id ?? null}
        hoveredId={hoveredId}
        allergies={filters.allergies}
        visibleIds={visibleIds}
        locationAddress={locationAddress}
        searchRequest={searchRequest}
        radiusMiles={maxDistance}
        onSelect={setSelectedId}
        onHover={setHoveredId}
        onPlacesChange={setRestaurants}
        onStatusChange={setMapStatus}
      />

      {selected ? (
        <PlacePanel
          place={selected}
          allergies={filters.allergies}
          isFavorite={isFavorite(selected.id)}
          onToggleFavorite={() => toggleFavorite(selected)}
          onClose={() => setSelectedId(null)}
        />
      ) : (
        <RestaurantList
          places={places}
          total={restaurants.length}
          allergies={filters.allergies}
          status={mapStatus === 'ready' && menusLoading ? 'loading' : mapStatus}
          possibleMatches={possibleMatches}
          radiusMiles={maxDistance}
          hoveredId={hoveredId}
          onSelect={setSelectedId}
          onHover={setHoveredId}
        />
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
                // Back to the nearby list, but only once — not on every keystroke in an empty box.
                setSearchRequest((prev) => (prev.query ? { query: '', id: prev.id + 1 } : prev));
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
