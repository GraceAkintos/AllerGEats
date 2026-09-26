// Distance filter options for the homepage search. `maxMiles: null` means no distance limit.
export const DISTANCE_OPTIONS = [
  { id: 'any', label: 'Any distance', maxMiles: null },
  { id: '5', label: 'Within 5 miles', maxMiles: 5 },
  { id: '10', label: 'Within 10 miles', maxMiles: 10 },
  { id: '15', label: 'Within 15 miles', maxMiles: 15 },
];
