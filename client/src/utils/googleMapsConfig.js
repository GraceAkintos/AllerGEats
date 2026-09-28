// Shared Google Maps loader config. Both values must stay the same reference across renders and
// across components — @react-google-maps/api keys its script cache by `id`, and a new `libraries`
// array on every render makes it think the config changed and reload the script.
export const GOOGLE_MAPS_LOADER_ID = 'google-map-script';
export const GOOGLE_MAPS_LIBRARIES = ['places'];
