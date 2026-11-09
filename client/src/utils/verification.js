// Restaurant-reported allergen safety. place.verification comes from the restaurant_verification
// and verified_allergen tables (approved submissions only, via POST /api/restaurants/sync):
//   null, or { verifiedAt, allergens: { nuts: { safe: true, notes: null }, ... } }
// Each allergen is 'safe' or 'unsafe' when the restaurant answered it, otherwise 'unverified'.

export function allergenStatus(place, id) {
  const answer = place.verification?.allergens?.[id];
  if (!answer) return 'unverified';
  return answer.safe ? 'safe' : 'unsafe';
}

export const isVerified = (place) => Boolean(place.verification);
export const allergenNote = (place, id) => place.verification?.allergens?.[id]?.notes ?? null;

export const safeAllergies = (place, allergies) => allergies.filter((id) => allergenStatus(place, id) === 'safe');
export const unsafeAllergies = (place, allergies) => allergies.filter((id) => allergenStatus(place, id) === 'unsafe');
// Verified safe for every one of these allergies.
export const isSafeFor = (place, allergies) =>
  allergies.length > 0 && safeAllergies(place, allergies).length === allergies.length;

// The allergens worth a badge: the user's own allergies the restaurant answered, or every
// answered allergen when the user hasn't picked any.
export function badgeAllergies(place, allergies) {
  const answered = Object.keys(place.verification?.allergens ?? {});
  return allergies.length > 0 ? allergies.filter((id) => answered.includes(id)) : answered;
}
