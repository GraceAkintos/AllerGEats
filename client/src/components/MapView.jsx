import { useEffect, useRef, useState } from 'react';
import { GoogleMap, MarkerF, OverlayView, useJsApiLoader } from '@react-google-maps/api';
import { GOOGLE_MAPS_LIBRARIES, GOOGLE_MAPS_LOADER_ID } from '../utils/googleMapsConfig.js';
import { distanceMiles, searchBounds } from '../utils/searchDistance.js';
import { DETAIL_FIELDS, mergePlaceDetails, placeToApp, resolveOpenNow, SEARCH_FIELDS } from '../utils/googlePlaces.js';

// Real map via the Google Maps JavaScript API, with real restaurants from the Places API (New)
// (Nearby Search for the pins, Place.fetchFields()/isOpen() for the selected restaurant panel).
// The older google.maps.places.PlacesService (nearbySearch/getDetails) needs the legacy "Places API"
// enabled on the project; this uses the Place class instead, which needs "Places API (New)" enabled.
const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
const CONTAINER_STYLE = { width: '100%', height: '100%' };
// Fallback when the account has no saved location.
const DEFAULT_CENTER = { lat: 37.209, lng: -93.2923 };
const MAP_OPTIONS = {
  disableDefaultUI: true,
  zoomControl: true,
  clickableIcons: false,
  styles: [
    { featureType: 'poi', stylers: [{ visibility: 'off' }] },     // hide all Google business/place icons
    { featureType: 'transit', stylers: [{ visibility: 'off' }] }, // hide bus/train icons
  ],
};

// Reports the live restaurant list up via onPlacesChange, so the parent can render the selected
// one in the details panel without this component needing to know anything about that panel.
export default function MapView({ selectedId, onSelect, onPlacesChange, visibleIds, onStatusChange, locationAddress, searchRequest, radiusMiles }) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: GOOGLE_MAPS_LOADER_ID,
    googleMapsApiKey: API_KEY ?? '',
    libraries: GOOGLE_MAPS_LIBRARIES,
  });

  const [map, setMap] = useState(null);
  const [restaurants, setRestaurants] = useState(null); // null until the first search resolves
  const [searchFailed, setSearchFailed] = useState(false);
  const [center, setCenter] = useState(null);
  const [area, setArea] = useState(null);
  const [locationError, setLocationError] = useState(false);
  const placeObjectsRef = useRef(new Map()); // id -> the live Place instance, needed to fetch more fields on click
  const detailsFetchedRef = useRef(new Set());
  const status = restaurants === null ? 'loading' : searchFailed ? 'error' : restaurants.length === 0 ? 'empty' : null;

  // Let the parent know whenever the restaurant list changes (a new search, or details arriving for one place).
  useEffect(() => {
    onPlacesChange(restaurants ?? []);
  }, [restaurants, onPlacesChange]);

  useEffect(() => {
    onStatusChange(!API_KEY || loadError || searchFailed || locationError ? 'error' : restaurants === null ? 'loading' : 'ready');
  }, [loadError, searchFailed, locationError, restaurants, onStatusChange]);

  // Resolve the saved ZIP/city once, before the first restaurant search.
  useEffect(() => {
    if (!isLoaded || !API_KEY) return;
    let cancelled = false;
    const locate = async () => {
      try {
        const result = locationAddress
          ? await new window.google.maps.Geocoder().geocode({ address: locationAddress })
          : null;
        const location = result?.results[0]?.geometry.location;
        if (locationAddress && !location) throw new Error('Location not found');
        if (!cancelled) {
          setCenter(location ? location.toJSON() : DEFAULT_CENTER);
          setArea(null);
          setLocationError(false);
        }
      } catch (error) {
        console.error(error);
        if (!cancelled) setLocationError(true);
      }
    };
    locate();
    return () => { cancelled = true; };
  }, [isLoaded, locationAddress]);

  // New submissions fetch from Google; they don't just filter the original 20.
  useEffect(() => {
    if (!map || !center) return;
    let cancelled = false;
    const search = async () => {
      setRestaurants(null);
      setSearchFailed(false);
      onSelect(null);
      placeObjectsRef.current = new Map();
      detailsFetchedRef.current = new Set();
      // Keep the search origin fixed when selecting a pin pans the map.
      // Only "Search this area" explicitly chooses a new origin.
      const searchCenter = area ?? center;
      const radiusMeters = radiusMiles * 1609.344;
      const { Place, SearchNearbyRankPreference } = window.google.maps.places;
      try {
        const { places } = searchRequest.query
          ? await Place.searchByText({
            fields: SEARCH_FIELDS,
            textQuery: searchRequest.query,
            includedType: 'restaurant',
            locationRestriction: searchBounds(searchCenter, radiusMiles),
            maxResultCount: 20,
            language: 'en-US',
          })
          : await Place.searchNearby({
            fields: SEARCH_FIELDS,
            locationRestriction: { center: searchCenter, radius: radiusMeters },
            includedPrimaryTypes: ['restaurant'],
            maxResultCount: 20,
            rankPreference: SearchNearbyRankPreference.POPULARITY,
            language: 'en-US',
          });
        if (cancelled) return;
        // Text search supports a rectangle, so also enforce the circular radius.
        const located = (places ?? []).filter((p) => p.location
          && distanceMiles(searchCenter, p.location.toJSON()) <= radiusMiles);
        placeObjectsRef.current = new Map(located.map((p) => [p.id, p]));
        detailsFetchedRef.current = new Set();
        setRestaurants(located.map((p) => ({
          ...placeToApp(p),
          distanceMiles: distanceMiles(searchCenter, p.location.toJSON()),
        })));
        if (located.length) {
          const bounds = new window.google.maps.LatLngBounds();
          located.forEach((p) => bounds.extend(p.location));
          map.fitBounds(bounds, 60);
        }
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        setRestaurants([]);
        setSearchFailed(true);
      }
    };
    search();
    return () => { cancelled = true; };
  }, [map, center, searchRequest, area, onSelect, radiusMiles]);

  // Selection from either the results list or a pin loads the same details.
  useEffect(() => {
    if (!selectedId || detailsFetchedRef.current.has(selectedId)) return;
    const placeObject = placeObjectsRef.current.get(selectedId);
    if (!placeObject) return;
    detailsFetchedRef.current.add(selectedId);
    map?.panTo(placeObject.location);
    const placeObjects = placeObjectsRef.current;
    placeObject.fetchFields({ fields: DETAIL_FIELDS })
      .then(async () => {
        const hours = await resolveOpenNow(placeObject);
        if (placeObjects !== placeObjectsRef.current) return;
        setRestaurants((prev) => prev?.map((r) => (r.id === selectedId ? { ...mergePlaceDetails(r, placeObject), hours } : r)));
      })
      .catch((err) => {
        console.error(err);
        detailsFetchedRef.current.delete(selectedId);
      });
  }, [selectedId, map]);

  const visibleRestaurants = (restaurants ?? []).filter((p) => visibleIds.includes(p.id));

  if (!API_KEY) {
    return (
      <div className="map map--placeholder" role="img" aria-label="Map placeholder">
        <p>Add <code>VITE_GOOGLE_MAPS_API_KEY</code> to <code>client/.env</code> to show the map.</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="map map--placeholder" role="img" aria-label="Map failed to load">
        <p>The map couldn’t load. Check the browser console and the API key’s restrictions.</p>
      </div>
    );
  }

  if (!isLoaded) {
    return <div className="map map--placeholder" role="img" aria-label="Loading map">Loading map…</div>;
  }

  return (
    <div className="map">
      <GoogleMap
        mapContainerStyle={CONTAINER_STYLE}
        center={center ?? DEFAULT_CENTER}
        zoom={14}
        options={MAP_OPTIONS}
        onLoad={setMap}
        onUnmount={() => setMap(null)}
        onClick={() => onSelect(null)}
      >
        {visibleRestaurants.map((p) => (
          <MarkerF
            key={p.id}
            position={{ lat: p.lat, lng: p.lng }}
            title={p.name}
            zIndex={p.id === selectedId ? 1 : 0}
            onClick={() => onSelect(p.id)}
          />
        ))}

        {/* Rendered with the selected restaurant last, so its label sits on top when labels overlap
            (DOM order settles stacking if an overlay's own pane container isolates z-index). */}
        {[...visibleRestaurants].sort((a, b) => (a.id === selectedId ? 1 : 0) - (b.id === selectedId ? 1 : 0)).map((p) => (
          <OverlayView
            key={`${p.id}-label`}
            position={{ lat: p.lat, lng: p.lng }}
            mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
            getPixelPositionOffset={(width) => ({ x: -(width / 2), y: 6 })}
          >
            <button
              type="button"
              className={`map__pin-label${p.id === selectedId ? ' is-selected' : ''}`}
              onClick={() => onSelect(p.id)}
            >
              {p.name}
            </button>
          </OverlayView>
        ))}
      </GoogleMap>

      <button
        className="map__search-area btn btn--secondary"
        type="button"
        disabled={!center || status === 'loading'}
        onClick={() => {
          onSelect(null);
          setArea(map.getCenter().toJSON());
        }}
      >Search this area</button>
      {locationError && <div className="map__status map__status--error">Couldn’t find your saved location. Check your preferences and that the Geocoding API is enabled.</div>}
      {!locationError && status === 'loading'  && <div className="map__status">Finding restaurants nearby…</div>}
      {!locationError && status === 'empty' && <div className="map__status">No restaurants found near this area.</div>}
      {status === 'error' && <div className="map__status map__status--error">Couldn’t load nearby restaurants. Check that “Places API (New)” is enabled for this key.</div>}
    </div>
  );
}
