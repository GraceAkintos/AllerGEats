// Additional categories belong only to AI menu analysis. Filters and profiles use the
// existing database list; this catalogue must never seed or expand that list.
export const MENU_PREFERENCES = [
  ['gluten', 'Gluten'], ['lactose', 'Lactose'], ['nuts', 'Nuts'],
  ['shellfish', 'Shellfish'], ['vegan', 'Vegan'], ['sesame', 'Sesame'],
  ['milk', 'Milk'], ['eggs', 'Eggs'], ['fish', 'Fish'], ['wheat', 'Wheat'],
  ['soy', 'Soy'], ['peanuts', 'Peanuts'], ['tree-nuts', 'Tree nuts'],
  ['vegetarian', 'Vegetarian'],
].map(([id, label]) => ({ id, label }));

export function analysisPreferences(preferences) {
  return [...preferences, ...MENU_PREFERENCES.filter((p) => !preferences.some(({ id }) => id === p.id))];
}
