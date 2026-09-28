import { useEffect, useRef, useState } from 'react';
import { GoogleMap, MarkerF, OverlayView, useJsApiLoader } from '@react-google-maps/api';
import { GOOGLE_MAPS_LIBRARIES, GOOGLE_MAPS_LOADER_ID } from '../utils/googleMapsConfig.js';
import { DETAIL_FIELDS, mergePlaceDetails, placeToApp, resolveOpenNow, SEARCH_FIELDS } from '../utils/googlePlaces.js';

// Real map via the Google Maps JavaScript API, with real restaurants from the Places API (New)
// (Nearby Search for the pins, Place.fetchFields()/isOpen() for the panel once a pin is clicked).
// The older google.maps.places.PlacesService (nearbySearch/getDetails) needs the legacy "Places API"
// enabled on the project; this uses the Place class instead, which needs "Places API (New)" enabled.
const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
const CONTAINER_STYLE = { width: '100%', height: '100%' };
// Springfield, MO — a stand-in center until the search location comes from what the user enters (preferences/search), not geolocation.
const DEFAULT_CENTER = { lat: 37.209, lng: -93.2923 };
const SEARCH_RADIUS_MILES = 10;
const SEARCH_RADIUS_METERS = SEARCH_RADIUS_MILES * 1609.34; // Places API (New) caps this at 50,000 m (~31 mi)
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
export default function MapView({ selectedId, onSelect, onPlacesChange }) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: GOOGLE_MAPS_LOADER_ID,
    googleMapsApiKey: API_KEY ?? '',
    libraries: GOOGLE_MAPS_LIBRARIES,
  });

  const [map, setMap] = useState(null);
  const [restaurants, setRestaurants] = useState(null); // null until the first search resolves
  const [searchFailed, setSearchFailed] = useState(false);
  const placeObjectsRef = useRef(new Map()); // id -> the live Place instance, needed to fetch more fields on click
  const detailsFetchedRef = useRef(new Set());
  const status = restaurants === null ? 'loading' : searchFailed ? 'error' : restaurants.length === 0 ? 'empty' : null;

  // Let the parent know whenever the restaurant list changes (a new search, or details arriving for one place).
  useEffect(() => {
    if (restaurants !== null) onPlacesChange(restaurants);
  }, [restaurants, onPlacesChange]);

  // Look up real restaurants near the search center once the map and the Places library are ready.
  useEffect(() => {
    if (!map || !isLoaded) return;
    let cancelled = false;
    placeObjectsRef.current = new Map();
    detailsFetchedRef.current = new Set();

    const { Place, SearchNearbyRankPreference } = window.google.maps.places;
    Place.searchNearby({
      fields: SEARCH_FIELDS,
      locationRestriction: { center: DEFAULT_CENTER, radius: SEARCH_RADIUS_METERS },
      includedPrimaryTypes: ['restaurant'],
      maxResultCount: 20,
      rankPreference: SearchNearbyRankPreference.POPULARITY,
      language: 'en-US',
    }).then(({ places }) => {
      if (cancelled) return;
      const located = (places ?? []).filter((p) => p.location);
      located.forEach((p) => placeObjectsRef.current.set(p.id, p));
      setRestaurants(located.map(placeToApp));
      setSearchFailed(false);
    }).catch((err) => {
      if (cancelled) return;
      console.error(err);
      setRestaurants([]);
      setSearchFailed(true);
    });

    return () => { cancelled = true; };
  }, [map, isLoaded]);

  const handleMarkerClick = (place) => {
    onSelect(place.id);
    if (detailsFetchedRef.current.has(place.id)) return;
    const placeObject = placeObjectsRef.current.get(place.id);
    if (!placeObject) return;
    detailsFetchedRef.current.add(place.id);

    placeObject.fetchFields({ fields: DETAIL_FIELDS })
      .then(async () => {
        const hours = await resolveOpenNow(placeObject);
        setRestaurants((prev) => prev.map((r) => (r.id === place.id ? { ...mergePlaceDetails(r, placeObject), hours } : r)));
      })
      .catch((err) => {
        console.error(err);
        detailsFetchedRef.current.delete(place.id); // allow a retry on the next click
      });
  };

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
        center={DEFAULT_CENTER}
        zoom={14}
        options={MAP_OPTIONS}
        onLoad={setMap}
        onUnmount={() => setMap(null)}
        onClick={() => onSelect(null)}
      >
        {(restaurants ?? []).map((p) => (
          <MarkerF
            key={p.id}
            position={{ lat: p.lat, lng: p.lng }}
            title={p.name}
            zIndex={p.id === selectedId ? 1 : 0}
            onClick={() => handleMarkerClick(p)}
          />
        ))}

        {/* Rendered with the selected restaurant last, so its label sits on top when labels overlap
            (DOM order settles stacking if an overlay's own pane container isolates z-index). */}
        {[...(restaurants ?? [])].sort((a, b) => (a.id === selectedId ? 1 : 0) - (b.id === selectedId ? 1 : 0)).map((p) => (
          <OverlayView
            key={`${p.id}-label`}
            position={{ lat: p.lat, lng: p.lng }}
            mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
            getPixelPositionOffset={(width) => ({ x: -(width / 2), y: 6 })}
          >
            <div
              className={`map__pin-label${p.id === selectedId ? ' is-selected' : ''}`}
              onClick={() => handleMarkerClick(p)}
            >
              {p.name}
            </div>
          </OverlayView>
        ))}
      </GoogleMap>

      {status === 'loading' && <div className="map__status">Finding restaurants nearby…</div>}
      {status === 'empty' && <div className="map__status">No restaurants found near this area.</div>}
      {status === 'error' && <div className="map__status map__status--error">Couldn’t load nearby restaurants. Check that “Places API (New)” is enabled for this key.</div>}
    </div>
  );
}
