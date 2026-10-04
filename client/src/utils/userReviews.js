// Data layer for the "User Reviews" section. Every function is async and returns plain
// objects, so swapping this file's internals for fetch('/api/...') calls later changes
// nothing in the UI. For now reviews are kept in this browser's localStorage.

const STORAGE_KEY = 'allergeats.userReviews.v1';
export const MAX_COMMENT_LENGTH = 1000;
export const MIN_COMMENT_LENGTH = 10;

function readAll() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(all) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    throw new Error('Could not save your review. Please try again.');
  }
}

export function validateUserReview({ rating, comment }) {
  const errors = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Choose a rating from 1 to 5 stars';
  const text = (comment ?? '').trim();
  if (text.length < MIN_COMMENT_LENGTH) errors.comment = `Write at least ${MIN_COMMENT_LENGTH} characters`;
  else if (text.length > MAX_COMMENT_LENGTH) errors.comment = `Keep your review under ${MAX_COMMENT_LENGTH} characters`;
  return errors;
}

export async function listUserReviews(placeId) {
  return [...(readAll()[placeId] ?? [])].sort((a, b) => b.createdAt - a.createdAt);
}

export async function createUserReview(placeId, { userId, author, rating, comment }) {
  const errors = validateUserReview({ rating, comment });
  if (Object.keys(errors).length > 0) throw new Error(Object.values(errors)[0]);
  const review = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    userId,
    author,
    rating,
    comment: comment.trim(),
    createdAt: Date.now(),
  };
  const all = readAll();
  all[placeId] = [review, ...(all[placeId] ?? [])];
  writeAll(all);
  return review;
}
