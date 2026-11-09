export const VERIFICATION_OPTIONS = [
  { allergenId: 1, label: 'Gluten', hint: 'Can you prepare meals suitable for guests who avoid gluten, including managing cross-contact?' },
  { allergenId: 3, label: 'Lactose', hint: 'Can you prepare meals suitable for guests who avoid lactose?' },
  { allergenId: 4, label: 'Nuts', hint: 'Can you prepare meals suitable for guests with nut allergies, including managing cross-contact?' },
  { allergenId: 7, label: 'Shellfish', hint: 'Can you prepare meals suitable for guests with shellfish allergies, including managing cross-contact?' },
  { allergenId: 5, label: 'Vegan', hint: 'Can you prepare meals without animal products or animal-derived ingredients?' },
];

export function validateVerification(values = {}) {
  const errors = {};
  if (typeof values.googlePlaceId !== 'string' || !values.googlePlaceId.trim() || values.googlePlaceId.trim().length > 255) {
    errors.googlePlaceId = 'Enter a Google Place ID of 1–255 characters.';
  }
  if (values.contactName != null && (typeof values.contactName !== 'string' || values.contactName.trim().length > 100)) {
    errors.contactName = 'Contact name must be 100 characters or fewer.';
  }
  if (typeof values.contactEmail !== 'string' || values.contactEmail.trim().length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.contactEmail.trim())) {
    errors.contactEmail = 'Enter a valid contact email address.';
  }
  const answers = values.answers;
  if (!Array.isArray(answers) || answers.length !== VERIFICATION_OPTIONS.length ||
      !VERIFICATION_OPTIONS.every(option => answers.filter(answer => answer?.allergenId === option.allergenId).length === 1)) {
    errors.answers = 'Answer each of the five allergy and dietary preference questions exactly once.';
    return errors;
  }
  for (const { allergenId, label } of VERIFICATION_OPTIONS) {
    const answer = answers.find(item => item.allergenId === allergenId);
    if (typeof answer.isSafe !== 'boolean') errors[`safe${allergenId}`] = `Choose Safe or Not safe for ${label}.`;
    if (answer.notes != null && (typeof answer.notes !== 'string' || answer.notes.trim().length > 500)) {
      errors[`notes${allergenId}`] = 'Notes must be 500 characters or fewer.';
    }
  }
  return errors;
}
