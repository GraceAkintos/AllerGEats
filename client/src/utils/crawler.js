// The allergy statements the site crawler quoted from a restaurant's website (server/crawl-routes.js).

const place = (placeId) => encodeURIComponent(placeId);

// { info, checking }: the restaurant's quoted allergy statements, and whether the site crawler is
// reading its website right now (it starts automatically when a logged-in user opens a restaurant that's due).
export async function fetchWebsiteAllergyInfo(placeId) {
  let response;
  try {
    response = await fetch(`/api/restaurants/${place(placeId)}/allergy-info`, { credentials: 'same-origin', cache: 'no-store' });
  } catch {
    throw new Error('Cannot reach the server. Please try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Something went wrong. Please try again.');
  return { info: data.allergyInfo ?? null, checking: data.checking === true };
}
