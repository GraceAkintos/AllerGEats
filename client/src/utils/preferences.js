export const EMPTY_PREFERENCES = { locationType: 'zip', zip: '', city: '', state: '', allergies: [] };

const STATES = new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC AS GU MP PR VI'.split(' '));

export function validatePreferences(values) {
  const errors = {};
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
    allergies: [...values.allergies],
  };
}
