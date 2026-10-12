export const MAX_COMMENT_LENGTH = 1000;
export const MIN_COMMENT_LENGTH = 10;

export function validateUserReview({ rating, comment, allergenId }) {
  const errors = {};
  if (!Number.isSafeInteger(allergenId) || allergenId < 1) errors.allergenId = 'Choose an allergen';
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Choose a rating from 1 to 5 stars';
  const text = (comment ?? '').trim();
  if (text.length < MIN_COMMENT_LENGTH) errors.comment = `Write at least ${MIN_COMMENT_LENGTH} characters`;
  else if (text.length > MAX_COMMENT_LENGTH) errors.comment = `Keep your review under ${MAX_COMMENT_LENGTH} characters`;
  return errors;
}

async function request(placeId, options) {
  const response = await fetch(`/api/restaurants/${encodeURIComponent(placeId)}/reviews`, {
    credentials: 'same-origin', ...options,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Could not load or save reviews. Please try again.');
  return data;
}

export async function listUserReviews(placeId) {
  return (await request(placeId)).reviews;
}

export async function createUserReview(placeId, { rating, comment, allergenId }) {
  const errors = validateUserReview({ rating, comment, allergenId });
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
  return (await request(placeId, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating, comment: comment.trim(), allergenId }),
  })).review;
}
