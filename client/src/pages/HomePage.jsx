import { useState } from 'react';
import Logo from '../components/Logo.jsx';
import MapView from '../components/MapView.jsx';
import NavMenu from '../components/NavMenu.jsx';
import PlacePanel from '../components/PlacePanel.jsx';
import { useToast } from '../components/toast-context.js';
import { navigate } from '../router/navigation.js';
import { PLACES } from '../data/places.js';

export default function HomePage() {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [favorites, setFavorites] = useState(() => new Set());

  const selected = PLACES.find((p) => p.id === selectedId) ?? null;

  const onSearch = (e) => {
    e.preventDefault();
    // No Places API call yet: this will search restaurants once the API is connected.
  };

  const toggleFavorite = (id) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const onSignOut = () => {
    // No session to clear yet: the UI just returns to the login screen.
    toast.success('Signed out');
    navigate('/login');
  };

  return (
    <div className="home">
      <MapView places={PLACES} selectedId={selectedId} onSelect={setSelectedId} />

      {selected && (
        <PlacePanel
          place={selected}
          isFavorite={favorites.has(selected.id)}
          onToggleFavorite={() => toggleFavorite(selected.id)}
          onClose={() => setSelectedId(null)}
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
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn btn--primary" type="submit">Search</button>
        </form>

        <NavMenu onSignOut={onSignOut} />
      </header>
    </div>
  );
}
