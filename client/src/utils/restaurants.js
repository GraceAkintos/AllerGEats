// Stores the restaurants from a map search in our database (keyed by Google place ID). Returns
// { ids, verifications }: a Map of place ID -> our restaurant_id (for linking allergen reports),
// and the restaurant-verified allergen safety of any of them, keyed by place ID.
export async function syncRestaurants(places) {
  const response = await fetch('/api/restaurants/sync', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ places: places.map((p) => ({ id: p.id, name: p.name })) }),
  });
  if (!response.ok) throw new Error(`Saving restaurants failed (${response.status})`);
  const { restaurants, verifications } = await response.json();
  return {
    ids: new Map(restaurants.map((r) => [r.google_place_id, r.restaurant_id])),
    verifications: verifications ?? {},
  };
}
