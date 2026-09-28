// Turns google.maps.places.Place instances (Places API — New) into the shape the homepage
// components expect (see the old src/data/places.js for the placeholder version of this shape).
const PRICE_LABELS = {
  PRICE_LEVEL_FREE: 'Free',
  PRICE_LEVEL_INEXPENSIVE: '$',
  PRICE_LEVEL_MODERATE: '$$',
  PRICE_LEVEL_EXPENSIVE: '$$$',
  PRICE_LEVEL_VERY_EXPENSIVE: '$$$$',
};
const GENERIC_TYPES = new Set(['restaurant', 'food', 'point_of_interest', 'establishment']);

// Fields for the nearby search — enough for a pin and the panel's first paint.
export const SEARCH_FIELDS = ['id', 'displayName', 'location', 'formattedAddress', 'rating', 'userRatingCount', 'priceLevel', 'types'];
// Fetched once per place, the first time it's clicked (phone + reviews; open/closed comes from place.isOpen()).
export const DETAIL_FIELDS = ['nationalPhoneNumber', 'reviews', 'regularOpeningHours'];

function toLatLng(location) {
  if (!location) return { lat: null, lng: null };
  // A google.maps.LatLng object (lat()/lng() methods), not plain numbers.
  return { lat: location.lat(), lng: location.lng() };
}

function cuisineFromTypes(types = []) {
  const specific = types.find((t) => !GENERIC_TYPES.has(t));
  if (!specific) return 'Restaurant';
  return specific.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// A Nearby Search (New) result is already a full Place instance — this reads it into a plain object.
export function placeToApp(place) {
  const { lat, lng } = toLatLng(place.location);
  return {
    id: place.id,
    name: place.displayName,
    cuisine: cuisineFromTypes(place.types),
    price: place.priceLevel ? (PRICE_LABELS[place.priceLevel] ?? null) : null,
    rating: place.rating ?? null,
    reviewCount: place.userRatingCount ?? 0,
    address: place.formattedAddress ?? '',
    phone: null,
    hours: null, // resolved async via place.isOpen() — see resolveOpenNow below
    lat,
    lng,
    // Allergen accommodations and reviewer allergen notes are our own app's data, not Google's —
    // these stay empty until a place is matched to a row in our restaurants database.
    accommodates: [],
    notes: 'Allergen info isn’t available for this restaurant yet. That will come from our own database once restaurants are matched to their Google listing.',
    reviews: [],
    detailsLoaded: false,
  };
}

// place.isOpen() is async (it may fetch opening-hours data itself if it wasn't already requested),
// so this is resolved separately from the plain fetchFields() call in mergePlaceDetails below.
export async function resolveOpenNow(place) {
  try {
    const open = await place.isOpen();
    if (open == null) return null;
    return open ? 'Open now' : 'Closed now';
  } catch {
    return null; // opening hours aren't published for this place
  }
}

export function mergePlaceDetails(appPlace, place) {
  return {
    ...appPlace,
    phone: place.nationalPhoneNumber ?? appPlace.phone,
    reviews: (place.reviews ?? []).slice(0, 5).map((r, i) => ({
      id: i + 1,
      author: r.authorAttribution?.displayName ?? 'Google user',
      rating: r.rating ?? null,
      date: r.relativePublishTimeDescription ?? '',
      avoids: [], // Google reviews don't tag allergens; this stays empty until reviews are our own.
      text: r.text ?? '',
    })),
    detailsLoaded: true,
  };
}
