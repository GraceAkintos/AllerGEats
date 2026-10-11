// Display-only extras for allergens. The list of allergens itself comes from the allergens table
// (GET /api/allergens); the table only has names, so the badge codes and "caters to" wording
// live here, keyed by allergen id. An allergen added to the table without an entry here still
// works: it gets a code from its name, and "<Name>-friendly".
const CODES = { nuts: 'NF', shellfish: 'SF', lactose: 'DF', gluten: 'GF', vegan: 'V' };
const ACCOMMODATION_NAMES = {
  nuts: 'Nut-friendly',
  shellfish: 'Shellfish-friendly',
  lactose: 'Dairy-free options',
  gluten: 'Gluten-free options',
  vegan: 'Vegan options',
};

export const allergenCode = (id, label = id) => CODES[id] ?? label.slice(0, 2).toUpperCase();
export const accommodationName = (id, label = id) => ACCOMMODATION_NAMES[id] ?? `${label}-friendly`;
