import { useEffect, useMemo, useRef, useState } from 'react';
import { GoogleMap, MarkerF, OverlayView, useJsApiLoader } from '@react-google-maps/api';
import AllergenBadges from './AllergenBadges.jsx';
import { GOOGLE_MAPS_LIBRARIES, GOOGLE_MAPS_LOADER_ID } from '../utils/googleMapsConfig.js';
import { DETAIL_FIELDS, mergePlaceDetails, placeToApp, resolveOpenNow, SEARCH_FIELDS } from '../utils/googlePlaces.js';
import { CLUSTER_MAX_ZOOM, labelOffset, layoutMap, pinScale } from '../utils/mapLayout.js';
import { syncRestaurants } from '../utils/restaurants.js';
import { distanceMiles, searchBounds } from '../utils/searchDistance.js';
import { isSafeFor, unsafeAllergies } from '../utils/verification.js';

// Real map via the Google Maps JavaScript API, with real restaurants from the Places API (New)
// (Nearby/Text Search for the pins, Place.fetchFields()/isOpen() for the selected restaurant panel).
// The older google.maps.places.PlacesService (nearbySearch/getDetails) needs the legacy "Places API"
// enabled on the project; this uses the Place class instead, which needs "Places API (New)" enabled.
const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
const CONTAINER_STYLE = { width: '100%', height: '100%' };
// Fallback when the account has no saved location.
const DEFAULT_CENTER = { lat: 37.209, lng: -93.2923 };
const DEFAULT_ZOOM = 14;
// "Search this area" only appears after a real move: the centre must shift by more than this
// share of the visible area's radius (and at least the minimum). Small pans and plain zooming
// wouldn't find anything new — results are the 20 nearest the search point, which hasn't moved.
const SEARCH_AREA_SHARE_OF_VIEW = 0.4;
const SEARCH_AREA_MIN_MILES = 0.3;
// "Back to my location" appears once the map is zoomed out to this level or further (about a whole
// city in view), or whenever the saved location is off screen.
const HOME_BUTTON_MAX_ZOOM = 11;
const MAP_OPTIONS = {
  disableDefaultUI: true,
  zoomControl: true,
  clickableIcons: false,
  styles: [
    // Hide Google's businesses (restaurants included) so our pins are the only places to pick from.
    { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
    // Keep landmarks (parks, schools, attractions, transit stations) as plain names for finding
    // your way around, without icons that compete with our pins.
    { featureType: 'poi', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  ],
};

// A map pin drawn in a 24×36 box (tip at the bottom centre), so it can be recoloured and resized.
const PIN_PATH = 'M12 0C5.37 0 0 5.37 0 12c0 8.6 10.4 22.2 11.2 23.5a1 1 0 0 0 1.6 0C13.6 34.2 24 20.6 24 12 24 5.37 18.63 0 12 0z';
const PIN_RED = '#ea4335';
const PIN_MATCH = '#476e00';  // --primary: verified safe for all of the user's allergies
const PIN_UNSAFE = '#6b6b6b'; // verified not safe for at least one of the user's allergies

const toLiteral = (latLng) => ({ lat: latLng.lat(), lng: latLng.lng() });

// Reports the live restaurant list up via onPlacesChange, so the parent can render the results
// list and the selected restaurant's details. hoveredId/onHover are shared with that list, so
// hovering either one highlights the other. visibleIds are the restaurants that pass the filters.
export default function MapView({
  selectedId, hoveredId, allergies, visibleIds, locationAddress, searchRequest, radiusMiles,
  onSelect, onHover, onPlacesChange, onStatusChange, guest = false,
}) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: GOOGLE_MAPS_LOADER_ID,
    googleMapsApiKey: API_KEY ?? '',
    libraries: GOOGLE_MAPS_LIBRARIES,
  });

  const mapRef = useRef(null);
  const [map, setMap] = useState(null);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM); // updated when the map settles
  const [center, setCenter] = useState(null); // the saved location, once geocoded
  const [area, setArea] = useState(null); // where "Search this area" last searched from
  const [movedTo, setMovedTo] = useState(null); // map centre after a real move, offered for "Search this area"
  const [awayFromHome, setAwayFromHome] = useState(false); // zoomed out too far, or the saved location is off screen
  const [locationError, setLocationError] = useState(false);
  const [results, setResults] = useState({ key: null, list: null, failed: false }); // list is null until the first search resolves
  const placeObjectsRef = useRef(new Map()); // id -> the live Place instance, needed to fetch more fields on click
  const detailsFetchedRef = useRef(new Set());
  const anchorRef = useRef(null); // map centre that movement is measured from
  const programmaticMoveRef = useRef(false); // the map is moving itself (fit results, reveal a pin, open a cluster)
  const keepSelectionRef = useRef(false); // the pending search came from "Search this area"
  const selectedIdRef = useRef(selectedId);
  const restaurantsRef = useRef(null);

  // Searches come from the saved location, or from wherever the map has since been moved to.
  const searchCenter = area ?? center;
  // Identifies the search the current results belong to, so old pins stay up until new ones arrive.
  const searchKey = searchCenter ? `${searchCenter.lat},${searchCenter.lng}|${radiusMiles}|${searchRequest.id}` : null;
  const restaurants = results.list;
  const searching = results.key !== searchKey;
  const status = restaurants === null ? 'loading' : searching ? 'updating' : results.failed ? 'error' : restaurants.length === 0 ? 'empty' : null;

  const layout = useMemo(() => {
    const visible = new Set(visibleIds);
    return layoutMap((restaurants ?? []).filter((p) => visible.has(p.id)), { zoom, selectedId, allergies });
  }, [restaurants, visibleIds, zoom, selectedId, allergies]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    restaurantsRef.current = restaurants;
  });

  // Let the parent know whenever the restaurant list changes (a new search, or details arriving for one place).
  useEffect(() => {
    onPlacesChange(restaurants ?? []);
  }, [restaurants, onPlacesChange]);

  useEffect(() => {
    onStatusChange(!API_KEY || loadError || results.failed || locationError ? 'error' : restaurants === null || searching ? 'loading' : 'ready');
  }, [loadError, results.failed, locationError, restaurants, searching, onStatusChange]);

  // Resolve the saved ZIP/city before the first restaurant search (and again if it changes).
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

  // The map jumps to the saved location once it's found; measure movement from wherever it lands.
  useEffect(() => {
    anchorRef.current = null;
  }, [center]);

  // The map moving itself shouldn't count as the user moving it (see handleIdle). The flag clears
  // on the next idle, or after a moment if the map didn't actually need to move.
  const moveMap = (move) => {
    programmaticMoveRef.current = true;
    setTimeout(() => { programmaticMoveRef.current = false; }, 2000);
    move(mapRef.current);
  };

  // Fetch the 20 restaurants nearest the search point (or matching the search box's text) within
  // the chosen radius. The previous pins stay up until the new results arrive.
  const searchQuery = searchRequest.query;
  useEffect(() => {
    if (!map || !searchCenter) return;
    let cancelled = false;
    const fromMove = keepSelectionRef.current;
    keepSelectionRef.current = false;

    const search = async () => {
      const radiusMeters = radiusMiles * 1609.344;
      const { Place, SearchNearbyRankPreference } = window.google.maps.places;
      try {
        const { places } = searchQuery
          ? await Place.searchByText({
            fields: SEARCH_FIELDS,
            textQuery: searchQuery,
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
            rankPreference: SearchNearbyRankPreference.DISTANCE,
            language: 'en-US',
          });
        if (cancelled) return;
        // Text search supports a rectangle, so also enforce the circular radius.
        const located = (places ?? []).filter((p) => p.location
          && distanceMiles(searchCenter, p.location.toJSON()) <= radiusMiles);
        // Display and sort by distance from the same center used by the radius filter.
        const found = located.map((p) => ({ ...placeToApp(p), distanceMiles: distanceMiles(searchCenter, p.location.toJSON()) }));

        // After "Search this area", keep the selected restaurant (and its loaded details) even if the
        // new search didn't return it, so its details panel stays open.
        const keptId = fromMove ? selectedIdRef.current : null;
        const kept = keptId && !found.some((r) => r.id === keptId)
          ? restaurantsRef.current?.find((r) => r.id === keptId &&
            Number.isFinite(r.lat) && Number.isFinite(r.lng) && distanceMiles(searchCenter, r) <= radiusMiles) : null;
        const keptObject = kept ? placeObjectsRef.current.get(keptId) : null;
        const keptFetched = kept && detailsFetchedRef.current.has(keptId);
        placeObjectsRef.current = new Map(located.map((p) => [p.id, p]));
        detailsFetchedRef.current = new Set(keptFetched ? [keptId] : []);
        if (keptObject) placeObjectsRef.current.set(keptId, keptObject);

        setResults({ key: searchKey, list: kept ? [...found, { ...kept, distanceMiles: distanceMiles(searchCenter, kept) }] : found, failed: false });

        // Fit a fresh search's results on screen; for "Search this area", leave the map where the user put it.
        if (located.length && !fromMove) {
          const bounds = new window.google.maps.LatLngBounds();
          located.forEach((p) => bounds.extend(p.location));
          moveMap((m) => m.fitBounds(bounds, 60));
        }
        // Saving needs an account, so the logged-out preview only shows Google's results.
        if (found.length === 0 || guest) return;

        // Save these restaurants to our database and tag each with its restaurant_id. The pins are
        // already showing, so if saving fails the map still works — the restaurants just lack an ID.
        // The reply also carries each restaurant's verified allergen safety, if it has any.
        syncRestaurants(found).then(({ ids, verifications }) => {
          if (cancelled) return;
          setResults((prev) => ({
            ...prev,
            list: prev.list.map((r) => ({
              ...r,
              restaurantId: ids.get(r.id) ?? r.restaurantId ?? null,
              verification: verifications[r.id] ?? r.verification ?? null,
            })),
          }));
        }).catch((err) => console.error(err));
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        setResults({ key: searchKey, list: [], failed: true });
      }
    };
    search();
    return () => { cancelled = true; };
  }, [map, searchKey, searchCenter, center, radiusMiles, searchQuery, guest]);

  // Selection from either the results list or a pin loads the same details. If that fails, it's
  // tried again the next time the restaurant is selected.
  useEffect(() => {
    if (!selectedId || detailsFetchedRef.current.has(selectedId)) return;
    const placeObject = placeObjectsRef.current.get(selectedId);
    if (!placeObject) return;
    detailsFetchedRef.current.add(selectedId);
    const placeObjects = placeObjectsRef.current;
    placeObject.fetchFields({ fields: DETAIL_FIELDS })
      .then(async () => {
        const hours = await resolveOpenNow(placeObject);
        if (placeObjects !== placeObjectsRef.current) return;
        setResults((prev) => ({
          ...prev,
          list: prev.list?.map((r) => (r.id === selectedId ? { ...mergePlaceDetails(r, placeObject), hours } : r)) ?? null,
        }));
      })
      .catch((err) => {
        console.error(err);
        detailsFetchedRef.current.delete(selectedId);
      });
  }, [selectedId]);

  // When a restaurant is selected, nudge the map just enough to show its pin clear of the search bar.
  useEffect(() => {
    const place = restaurantsRef.current?.find((r) => r.id === selectedId);
    if (!map || !place) return;
    const bounds = new window.google.maps.LatLngBounds({ lat: place.lat, lng: place.lng });
    programmaticMoveRef.current = true;
    const timer = setTimeout(() => { programmaticMoveRef.current = false; }, 2000);
    map.panToBounds(bounds, { top: 110, left: 40, right: 40, bottom: 40 });
    return () => clearTimeout(timer);
  }, [map, selectedId]);

  // Runs whenever the map stops moving: the zoom drives what's drawn, and a big enough move by
  // the user offers "Search this area" (see SEARCH_AREA_* above).
  const handleIdle = () => {
    const m = mapRef.current;
    const bounds = m?.getBounds();
    if (!bounds) return;
    setZoom(m.getZoom());
    const viewCenter = toLiteral(m.getCenter());
    setAwayFromHome(Boolean(center) && (m.getZoom() <= HOME_BUTTON_MAX_ZOOM || !bounds.contains(center)));

    if (programmaticMoveRef.current || !anchorRef.current) {
      programmaticMoveRef.current = false;
      anchorRef.current = viewCenter;
      setMovedTo(null);
      return;
    }
    const viewRadius = distanceMiles(viewCenter, toLiteral(bounds.getNorthEast()));
    const moved = distanceMiles(viewCenter, anchorRef.current);
    setMovedTo(moved > Math.max(SEARCH_AREA_MIN_MILES, viewRadius * SEARCH_AREA_SHARE_OF_VIEW) ? viewCenter : null);
  };

  // Back to the saved location at the usual zoom. If "Search this area" had moved the search
  // elsewhere, search around the saved location again (that search fits its results on screen).
  const goHome = () => {
    setMovedTo(null);
    if (area) {
      setArea(null);
      return;
    }
    moveMap((m) => {
      m.panTo(center);
      m.setZoom(DEFAULT_ZOOM);
    });
  };

  const searchThisArea = () => {
    anchorRef.current = movedTo;
    keepSelectionRef.current = true;
    setArea(movedTo);
    setMovedTo(null);
  };

  // Zoom in on a cluster's restaurants, always at least one level closer so it can split apart.
  const zoomIntoCluster = (cluster) => {
    const m = mapRef.current;
    if (!m) return;
    const startZoom = m.getZoom();
    const bounds = new window.google.maps.LatLngBounds();
    cluster.members.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
    moveMap((target) => target.fitBounds(bounds, 80));
    window.google.maps.event.addListenerOnce(m, 'idle', () => {
      if (m.getZoom() <= startZoom) moveMap((target) => target.setZoom(Math.max(startZoom + 1, CLUSTER_MAX_ZOOM + 1)));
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

  const { Point } = window.google.maps;
  // Named pins in priority order, then the hovered one (hovering reveals a name that was hidden
  // to avoid overlap). Later ones are drawn on top.
  const labeledPins = layout.pins.filter((p) => layout.labeled.has(p.id) && p.id !== hoveredId).reverse();
  const hoveredPin = layout.pins.find((p) => p.id === hoveredId);
  if (hoveredPin) labeledPins.push(hoveredPin);

  return (
    <div className="map">
      <GoogleMap
        mapContainerStyle={CONTAINER_STYLE}
        center={center ?? DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        options={MAP_OPTIONS}
        onLoad={(m) => { mapRef.current = m; setMap(m); }}
        onUnmount={() => { mapRef.current = null; setMap(null); }}
        onIdle={handleIdle}
        onClick={() => onSelect(null)}
      >
        {layout.pins.map((p) => {
          const isSelected = p.id === selectedId;
          const isHovered = p.id === hoveredId;
          const match = isSafeFor(p, allergies);
          const unsafe = !match && unsafeAllergies(p, allergies).length > 0;
          const scale = pinScale(isSelected, isHovered);
          return (
            <MarkerF
              key={p.id}
              position={{ lat: p.lat, lng: p.lng }}
              title={p.name}
              zIndex={isSelected ? 1000 : isHovered ? 999 : match ? 10 : unsafe ? 0 : 1}
              icon={{
                path: PIN_PATH,
                fillColor: match ? PIN_MATCH : unsafe ? PIN_UNSAFE : PIN_RED,
                fillOpacity: 1,
                strokeColor: isSelected ? '#2c2a1a' : '#fff',
                strokeWeight: isSelected ? 2.5 : 1.5,
                scale,
                anchor: new Point(12, 36),
                labelOrigin: new Point(12, 12),
              }}
              label={match || unsafe
                ? { text: match ? '✓' : '✕', color: '#fff', fontSize: `${13 * scale}px`, fontWeight: '700' }
                : { text: '●', color: '#8c1d14', fontSize: `${9 * scale}px` }}
              onClick={() => onSelect(p.id)}
              onMouseOver={() => onHover(p.id)}
              onMouseOut={() => onHover(null)}
            />
          );
        })}

        {layout.clusters.map((c) => {
          const size = Math.min(34 + c.members.length * 2, 56);
          return (
            <OverlayView
              key={`cluster-${c.id}`}
              position={c.position}
              mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
              getPixelPositionOffset={(width, height) => ({ x: -width / 2, y: -height / 2 })}
            >
              <button
                type="button"
                className={`map__cluster${c.members.some((m) => isSafeFor(m, allergies)) ? ' has-match' : ''}`}
                style={{ width: size, height: size }}
                aria-label={`${c.members.length} restaurants here. Zoom in.`}
                onClick={(e) => { e.stopPropagation(); zoomIntoCluster(c); }}
              >
                {c.members.length}
              </button>
            </OverlayView>
          );
        })}

        {labeledPins.map((p) => {
          const isSelected = p.id === selectedId;
          const isHovered = p.id === hoveredId;
          const scale = pinScale(isSelected, isHovered);
          return (
            <OverlayView
              key={`${p.id}-label`}
              position={{ lat: p.lat, lng: p.lng }}
              mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
              getPixelPositionOffset={(width, height) => labelOffset(scale, height)}
            >
              <button
                type="button"
                className={`map__pin-label${isSelected ? ' is-selected' : ''}${isHovered ? ' is-hovered' : ''}`}
                onClick={() => onSelect(p.id)}
                onMouseEnter={() => onHover(p.id)}
                onMouseLeave={() => onHover(null)}
              >
                <span className="map__pin-name">{p.name}</span>
                {layout.showBadges && <AllergenBadges place={p} allergies={allergies} />}
              </button>
            </OverlayView>
          );
        })}
      </GoogleMap>

      {movedTo && !searching && (
        <div className="map__actions">
          <button className="btn btn--secondary" type="button" onClick={searchThisArea}>
            Search this area
          </button>
        </div>
      )}
      {awayFromHome && (
        <button
          className="map__home"
          type="button"
          onClick={goHome}
          aria-label={locationAddress ? 'Back to my location' : 'Back to start'}
          title={locationAddress ? 'Back to my location' : 'Back to start'}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <circle cx="12" cy="12" r="1" fill="currentColor" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
      )}
      {locationError && <div className="map__status map__status--error">Couldn’t find your saved location. Check your preferences and that the Geocoding API is enabled.</div>}
      {!locationError && status === 'loading' && <div className="map__status">Finding restaurants nearby…</div>}
      {!locationError && status === 'updating' && <div className="map__status">Updating restaurants for this area…</div>}
      {!locationError && status === 'empty' && <div className="map__status">No restaurants found near this area.</div>}
      {status === 'error' && <div className="map__status map__status--error">Couldn’t load nearby restaurants. Check that “Places API (New)” is enabled for this key.</div>}
    </div>
  );
}
