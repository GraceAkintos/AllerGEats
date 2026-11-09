import { useEffect, useRef, useState } from 'react';
import { useJsApiLoader } from '@react-google-maps/api';
import { GOOGLE_MAPS_LIBRARIES, GOOGLE_MAPS_LOADER_ID } from '../utils/googleMapsConfig.js';
import Field from './Field.jsx';

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
const FIELDS = ['id', 'displayName', 'formattedAddress'];
const toRestaurant = place => ({ id: place.id, name: place.displayName, address: place.formattedAddress });

export default function RestaurantPicker({ restaurant, onChange, disabled }) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: GOOGLE_MAPS_LOADER_ID, googleMapsApiKey: API_KEY ?? '', libraries: GOOGLE_MAPS_LIBRARIES,
  });
  const [invitedId] = useState(() => new URLSearchParams(window.location.search).get('google_place_id'));
  const [invitation, setInvitation] = useState({ loading: Boolean(invitedId), place: null, error: '' });
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('');
  const [search, setSearch] = useState({ loading: false, results: null, error: '' });
  const requestId = useRef(0);

  useEffect(() => {
    if (!invitedId || !API_KEY || !isLoaded) return;
    let cancelled = false;
    const resolve = async () => {
      try {
        const { Place } = await window.google.maps.importLibrary('places');
        const place = new Place({ id: invitedId });
        await place.fetchFields({ fields: FIELDS });
        if (!place.displayName || !place.formattedAddress) throw new Error('Missing restaurant details');
        if (!cancelled) setInvitation({ loading: false, place: toRestaurant(place), error: '' });
      } catch {
        if (!cancelled) setInvitation({ loading: false, place: null, error: 'We couldn’t find the restaurant in your invitation. Search for your restaurant below.' });
      }
    };
    resolve();
    return () => { cancelled = true; };
  }, [invitedId, isLoaded]);

  const searchRestaurants = async event => {
    event.preventDefault();
    if (!query.trim() || !city.trim() || search.loading) return;
    const current = ++requestId.current;
    setSearch({ loading: true, results: null, error: '' });
    try {
      const { Place } = await window.google.maps.importLibrary('places');
      const { places } = await Place.searchByText({
        textQuery: `${query.trim()}, ${city.trim()}`, fields: FIELDS, includedType: 'restaurant',
      });
      if (current === requestId.current) setSearch({ loading: false, results: places.filter(place => place.displayName && place.formattedAddress).map(toRestaurant), error: '' });
    } catch {
      if (current === requestId.current) setSearch({ loading: false, results: null, error: 'Restaurant search is unavailable. Please try again.' });
    }
  };

  if (restaurant) return (
    <section className="verification__restaurant" aria-label="Confirmed restaurant">
      <span className="verification__eyebrow">Your restaurant</span>
      <h3>{restaurant.name}</h3>
      <p>{restaurant.address}</p>
      <button className="btn btn--secondary" type="button" disabled={disabled} onClick={() => onChange(null)}>Choose a different restaurant</button>
    </section>
  );

  return (
    <section className="verification__picker" aria-labelledby="restaurant-picker-title">
      <h2 id="restaurant-picker-title">Find your restaurant</h2>
      <p className="verification__hint">Confirm the name and address of the location you manage before filling out the form.</p>
      {!API_KEY || loadError ? <p role="alert">Restaurant search is currently unavailable. Please try again later.</p> : !isLoaded ? <p role="status">Loading restaurant search…</p> : (
        <>
          {invitation.loading && <p role="status">Finding the restaurant in your invitation…</p>}
          {invitation.error && <p role="alert">{invitation.error}</p>}
          {invitation.place && (
            <div className="verification__restaurant">
              <span className="verification__eyebrow">Is this your restaurant?</span>
              <h3>{invitation.place.name}</h3>
              <p>{invitation.place.address}</p>
              <button className="btn btn--primary" type="button" disabled={disabled} onClick={() => onChange(invitation.place)}>This is my restaurant</button>
            </div>
          )}
          <form onSubmit={searchRestaurants} aria-busy={search.loading}>
            <Field label="Restaurant name" required disabled={disabled || search.loading} maxLength={150} value={query} onChange={event => setQuery(event.target.value)} placeholder="e.g. Civil Kitchen" />
            <Field label="City or ZIP code" required disabled={disabled || search.loading} maxLength={150} value={city} onChange={event => setCity(event.target.value)} placeholder="e.g. Springfield, MO" />
            <button className="btn btn--secondary" type="submit" disabled={disabled || search.loading || !query.trim() || !city.trim()}>{search.loading ? 'Searching…' : 'Search restaurants'}</button>
          </form>
          {search.error && <p className="field__error" role="alert">{search.error}</p>}
          {search.results && (
            <div aria-live="polite">
              <p className="verification__hint">{search.results.length ? 'Select your restaurant’s exact location.' : 'No restaurants found. Try a different name or nearby city.'}</p>
              <ul className="verification__results">
                {search.results.map(place => <li key={place.id}>
                  <button type="button" disabled={disabled} onClick={() => onChange(place)}>
                    <strong>{place.name}</strong><span>{place.address}</span><span className="link">This is my restaurant</span>
                  </button>
                </li>)}
              </ul>
            </div>
          )}
          <p className="verification__hint">Restaurant listings from <a className="link" href="https://maps.google.com" target="_blank" rel="noopener noreferrer">Google Maps</a>.</p>
        </>
      )}
    </section>
  );
}
