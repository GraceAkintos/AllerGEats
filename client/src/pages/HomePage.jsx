import { useContext, useMemo, useState } from 'react';
import FilterPanel from '../components/FilterPanel.jsx';
import { useAuth } from '../components/auth-context.js';
import Logo from '../components/Logo.jsx';
import MapView from '../components/MapView.jsx';
import NavMenu from '../components/NavMenu.jsx';
import PlacePanel from '../components/PlacePanel.jsx';
import { PreferencesContext } from '../components/preferences-context.js';
import RestaurantList from '../components/RestaurantList.jsx';
import { useToast } from '../components/toast-context.js';
import Link from '../router/Link.jsx';
import { navigate } from '../router/navigation.js';
import { useFavorites } from '../utils/useFavorites.js';
import { DEFAULT_DISTANCE_ID, DISTANCE_OPTIONS } from '../constants/distances.js';
import { allergyMatch, compareAllergyMatches } from '../utils/allergyMatch.js';
import { useMenus } from '../utils/useMenus.js';

const EMPTY_FILTERS = { allergies: [], maxDistanceId: DEFAULT_DISTANCE_ID };

// `guest`: shown to visitors who aren't logged in. The page is visible but can't be used; a prompt
// on top asks them to log in or sign up. Nothing that needs an account is loaded.
export default function HomePage({ guest = false }) {
  const toast = useToast();
  const { user, logout } = useAuth();
  const { preferences } = useContext(PreferencesContext);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);
  const { isFavorite, toggleFavorite: toggleSaved } = useFavorites(user?.id ?? null);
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

  // MapView enforces radius. Within it, prioritize verified answers and supported menu
  // options, then retain restaurants needing confirmation.
  const menuIds = useMemo(() => (guest ? [] : restaurants.map((p) => p.id)), [guest, restaurants]);
  const { menus, loading: menusLoading, preparing, waitingForBudget } = useMenus(menuIds);
  const matches = useMemo(
    () => new Map(restaurants.map((p) => [p.id, allergyMatch(p, filters.allergies, menus.get(p.id))])),
    [restaurants, filters.allergies, menus],
  );
  const places = useMemo(
    () => restaurants
      .filter((p) => matches.get(p.id)?.show)
      .sort((a, b) => compareAllergyMatches(a, b, matches, filters.allergies)),
    [restaurants, matches, filters.allergies],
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
      {/* `inert` makes everything underneath unclickable and skipped by the keyboard for guests. */}
      <div className="home__content" inert={guest || undefined}>
      <MapView
        guest={guest}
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
          key={selected.id}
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
          status={mapStatus === 'ready' && waitingForBudget ? 'waiting' : mapStatus === 'ready' && (menusLoading || preparing) ? 'analyzing' : mapStatus}
          matches={matches}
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

        {!guest && <NavMenu onSignOut={onSignOut} />}
      </header>
      </div>

      {guest && (
        <div className="guest-gate" role="dialog" aria-modal="true" aria-labelledby="guest-gate-title">
          <div className="guest-gate__card">
            <Logo />
            <h1 id="guest-gate-title">Log in to find restaurants</h1>
            <p>Create a free account to search restaurants that match your allergies and dietary preferences, save favorites and read reviews.</p>
            <div className="guest-gate__actions">
              <Link className="btn btn--primary btn--lg btn--block" to="/register">Sign up</Link>
              <Link className="btn btn--secondary btn--lg btn--block" to="/login">Log in</Link>
            </div>
            <Link className="link" to="/">Back to the home page</Link>
          </div>
        </div>
      )}
    </div>
  );
}
