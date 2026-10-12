// Saved ("favorite") restaurants. Restaurants come live from Google, so what's stored is a small
// snapshot of each one (enough to draw its card on the Favorites page without another lookup).
// Favorites are kept per account in this browser's localStorage; this file is the only place
// that touches storage, so moving them to a server later means changing just these functions.

const storageKey = (userId) => `allergeats.favorites.v1.${userId}`;

export function toFavorite(place) {
  return {
    id: place.id,
    name: place.name,
    cuisine: place.cuisine ?? '',
    price: place.price ?? null,
    rating: place.rating ?? null,
    reviewCount: place.reviewCount ?? 0,
    address: place.address ?? '',
    lat: place.lat ?? null,
    lng: place.lng ?? null,
    accommodates: Array.isArray(place.accommodates) ? place.accommodates : [],
    savedAt: Date.now(),
  };
}

export function loadFavorites(userId) {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string');
  } catch {
    return [];
  }
}

export function saveFavorites(userId, favorites) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(favorites));
    return true;
  } catch {
    return false; // storage full or blocked: favorites still work for this visit
  }
}

// The place's id is its Google place_id, so destination_place_id gives exact directions.
export function directionsUrl(place) {
  const destination = place.lat != null && place.lng != null
    ? `${place.lat},${place.lng}`
    : encodeURIComponent(`${place.name}, ${place.address}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&destination_place_id=${place.id}`;
}
