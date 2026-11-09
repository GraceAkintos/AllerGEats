// The supported allergies, from the allergens table: [{ id: 'nuts', allergenId: 4, label: 'Nuts' }].
export async function fetchAllergens() {
  const response = await fetch('/api/allergens', { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Loading allergens failed (${response.status})`);
  const { allergens } = await response.json();
  return allergens;
}
