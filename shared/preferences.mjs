import { ALLERGENS } from './allergens.mjs';
export const EMPTY_PREFERENCES = { locationType: 'zip', zip: '', city: '', state: '', allergies: [] };

const STATES = new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC AS GU MP PR VI'.split(' '));

export function validatePreferences(values) {
  const errors = {};
  if (!values || ['locationType', 'zip', 'city', 'state'].some(key => typeof values[key] !== 'string')) {
    return { locationType: 'Enter a valid location' };
  }
  if (values.city.length > 100) errors.city = 'City must be 100 characters or fewer';
  if (!Array.isArray(values.allergies) || values.allergies.length > ALLERGENS.length ||
      values.allergies.some(id => !ALLERGENS.some(allergen => allergen.id === id))) {
    errors.allergies = 'Choose supported allergy preferences';
  }
  if (values.locationType === 'zip') {
    if (!/^\d{5}$/.test(values.zip.trim())) errors.zip = 'Enter a 5-digit ZIP code';
  } else if (values.locationType === 'city') {
    if (!values.city.trim()) errors.city = 'Enter your city';
    if (!STATES.has(values.state.trim().toUpperCase())) errors.state = 'Enter a valid US state abbreviation, like IL';
  } else {
    errors.locationType = 'Choose a location type';
  }
  return errors;
}

export function normalizePreferences(values) {
  return {
    locationType: values.locationType,
    zip: values.locationType === 'zip' ? values.zip.trim() : '',
    city: values.locationType === 'city' ? values.city.trim() : '',
    state: values.locationType === 'city' ? values.state.trim().toUpperCase() : '',
    allergies: [...new Set(values.allergies)],
  };
}

// Keep compatibility with the existing VARCHAR(300), including JSON escaping.
export function serializePreferences(values) {
  const serialized = JSON.stringify(normalizePreferences(values));
  if ([...serialized].length > 300) throw new Error('Preferences are too long. Please shorten the city name.');
  return serialized;
}

export function readPreferences(stored) {
  try {
    const values = JSON.parse(stored);
    return Object.keys(validatePreferences(values)).length ? null : normalizePreferences(values);
  } catch { return null; }
}
