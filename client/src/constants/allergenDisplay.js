// Short badge codes for allergens (map labels, list cards, favorites). The list of allergens itself
// comes from the allergens table (GET /api/allergens), which only has names, so the codes live
// here, keyed by allergen id. An allergen without an entry gets the first two letters of its name.
const CODES = { nuts: 'NF', shellfish: 'SF', lactose: 'DF', gluten: 'GF', vegan: 'V', sesame: 'SE' };

export const allergenCode = (id, label = id) => CODES[id] ?? label.slice(0, 2).toUpperCase();
