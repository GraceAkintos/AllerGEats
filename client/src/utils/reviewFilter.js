// Filters a place's reviews by the allergy preferences the user picked.
//
// Google reviews carry no allergen tags, so a review counts as relevant to an allergy when
//   1. its `avoids` list contains that allergen id (our own reviews can be tagged), or
//   2. its text mentions that allergen / diet (e.g. "gluten-free", "celiac", "vegan", "shrimp").
// A review is kept when it is relevant to at least one selected allergy.
// With no allergies selected, every review is returned untouched.

const KEYWORDS = {
  gluten: ['gluten', 'celiac', 'coeliac', 'gf', 'wheat'],
  vegan: ['vegan', 'vegetarian', 'plant[- ]based', 'veggie'],
  nuts: ['nuts?', 'peanuts?', 'almonds?', 'cashews?', 'walnuts?', 'pecans?', 'pistachios?'],
  shellfish: ['shellfish', 'shrimp', 'crab', 'lobster', 'prawns?', 'oysters?', 'clams?', 'mussels?'],
  lactose: ['lactose', 'dairy', 'milk'],
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const patternCache = new Map();
function patternFor(id, label) {
  const key = `${id}|${label ?? ''}`;
  if (!patternCache.has(key)) {
    const words = KEYWORDS[id] ?? [escapeRegExp(id.toLowerCase()), ...(label ? [escapeRegExp(label.toLowerCase())] : [])];
    patternCache.set(key, new RegExp(`\\b(?:${words.join('|')})\\b`, 'i'));
  }
  return patternCache.get(key);
}

export function reviewMatchesAllergy(review, id, label) {
  if (review.avoids?.includes(id)) return true;
  return patternFor(id, label).test(review.text ?? '');
}

// `labels` is an optional { [allergenId]: label } map used for allergens without built-in keywords.
export function filterReviewsByAllergies(reviews, allergies, labels = {}) {
  if (!allergies || allergies.length === 0) return reviews;
  return reviews.filter((review) => allergies.some((id) => reviewMatchesAllergy(review, id, labels[id])));
}
