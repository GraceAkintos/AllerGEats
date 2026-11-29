// Saved ("favorite") restaurants. Restaurants come live from Google, so what's stored is a small
// snapshot of each one (enough to draw its card on the Favorites page without another lookup).
// Favorites are saved to the account on the server (/api/favorites). Older versions kept them in
// this browser's localStorage; useFavorites moves those to the account the first time it loads.

const legacyKey = (userId) => `allergeats.favorites.v1.${userId}`;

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
    verification: place.verification ?? null, // as it was when saved
    savedAt: Date.now(),
  };
}

// Favorites saved in this browser by the older localStorage version.
export function loadLegacyFavorites(userId) {
  try {
    const parsed = JSON.parse(localStorage.getItem(legacyKey(userId)) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string');
  } catch {
    return [];
  }
}

export function clearLegacyFavorites(userId) {
  try { localStorage.removeItem(legacyKey(userId)); } catch { /* storage blocked: nothing to clear */ }
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`/api/favorites${path}`, {
      credentials: 'same-origin',
      ...options,
      headers: options.body ? { 'Content-Type': 'application/json' } : {},
    });
  } catch {
    throw new Error('Cannot reach the server. Please try again.');
  }
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Could not update your favorites. Please try again.');
  return data;
}

export const fetchFavorites = async () => (await request('')).favorites;
export const saveFavorite = (favorite) => request(`/${encodeURIComponent(favorite.id)}`, { method: 'PUT', body: JSON.stringify(favorite) });
export const deleteFavorite = (id) => request(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const importFavorites = (favorites) => request('/import', { method: 'POST', body: JSON.stringify({ favorites }) });

// The place's id is its Google place_id, so destination_place_id gives exact directions.
export function directionsUrl(place) {
  const destination = place.lat != null && place.lng != null
    ? `${place.lat},${place.lng}`
    : encodeURIComponent(`${place.name}, ${place.address}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&destination_place_id=${place.id}`;
}
