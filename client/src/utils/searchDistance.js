const EARTH_RADIUS_MILES = 3958.7613;
const radians = (degrees) => degrees * Math.PI / 180;

// Straight-line distance, matching the circular Nearby Search restriction.
export function distanceMiles(from, to) {
  const lat = radians(to.lat - from.lat);
  const lng = radians(to.lng - from.lng);
  const a = Math.sin(lat / 2) ** 2
    + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(lng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(Math.min(1, a)));
}

// Text search accepts a rectangle rather than a circle. Cover the circle here,
// then remove results outside the selected radius using distanceMiles.
export function searchBounds(center, miles) {
  const angularRadius = miles / EARTH_RADIUS_MILES;
  const latOffset = angularRadius * 180 / Math.PI;
  const lngOffset = Math.asin(Math.min(1, Math.sin(angularRadius) / Math.cos(radians(center.lat)))) * 180 / Math.PI;
  const wrap = (lng) => ((lng + 540) % 360) - 180;
  return {
    north: Math.min(90, center.lat + latOffset),
    south: Math.max(-90, center.lat - latOffset),
    east: wrap(center.lng + lngOffset),
    west: wrap(center.lng - lngOffset),
  };
}
