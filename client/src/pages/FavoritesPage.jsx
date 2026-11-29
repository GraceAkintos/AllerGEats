import { useContext } from 'react';
import AllergenBadges from '../components/AllergenBadges.jsx';
import VerifiedTag from '../components/VerifiedTag.jsx';
import { useAuth } from '../components/auth-context.js';
import Logo from '../components/Logo.jsx';
import { PreferencesContext } from '../components/preferences-context.js';
import { useToast } from '../components/toast-context.js';
import Link from '../router/Link.jsx';
import { directionsUrl } from '../utils/favorites.js';
import { useFavorites } from '../utils/useFavorites.js';

const HEART = 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z';

// The restaurants this account has saved from the map.
export default function FavoritesPage() {
  const { user } = useAuth();
  const { preferences } = useContext(PreferencesContext);
  const toast = useToast();
  const { favorites, status, removeFavorite } = useFavorites(user.id);
  const allergies = preferences?.allergies ?? [];

  const onRemove = (place) => {
    removeFavorite(place.id);
    toast.success(`Removed ${place.name} from favorites`);
  };

  return (
    <div className="favs">
      <header className="favs__bar">
        <div className="home__brand"><Logo /></div>
        <Link className="btn btn--secondary" to="/home">← Back to map</Link>
      </header>

      <main className="favs__main">
        <h1>Favorite restaurants</h1>
        <p className="favs__summary" role="status">
          {status === 'loading' ? 'Loading your favorites…'
            : status === 'error' ? 'Couldn’t load your favorites. Please refresh to try again.'
            : favorites.length === 0 ? 'Nothing saved yet' : `${favorites.length} saved restaurant${favorites.length === 1 ? '' : 's'}`}
        </p>

        {status !== 'ready' ? null : favorites.length === 0 ? (
          <div className="favs__empty">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={HEART} /></svg>
            <p>Tap the Favorite button on a restaurant to save it here.</p>
            <Link className="btn btn--primary" to="/home">Find restaurants</Link>
          </div>
        ) : (
          <ul className="favs__list">
            {favorites.map((place) => (
              <li key={place.id} className="favs__card">
                <div className="results__row">
                  <h2 className="results__name">{place.name}</h2>
                </div>
                <span className="results__meta">{place.rating != null ? `★ ${place.rating.toFixed(1)} (${place.reviewCount} reviews)` : 'No ratings yet'}</span>
                <span className="results__meta">{place.cuisine}{place.price ? ` · ${place.price}` : ''}</span>
                <span className="results__address">{place.address}</span>
                {place.verification && <VerifiedTag />}
                <AllergenBadges place={place} allergies={allergies} />
                <div className="favs__actions">
                  <a className="btn btn--primary" href={directionsUrl(place)} target="_blank" rel="noopener noreferrer">Directions</a>
                  <button className="btn btn--secondary" type="button" aria-label={`Remove ${place.name} from favorites`} onClick={() => onRemove(place)}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
