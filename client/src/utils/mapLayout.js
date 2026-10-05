// Decides what the homepage map shows at each zoom level: numbered clusters when zoomed out,
// pins with only the most relevant names at medium zoom, and every name that fits (plus
// allergen badges) up close. Names never overlap — a lower-priority name that would collide
// with another name or pin is dropped, leaving that restaurant as a pin you can hover/click.

// Google Maps zoom levels (higher = closer in).
export const CLUSTER_MAX_ZOOM = 13; // at or below this, nearby pins merge into numbered clusters
export const CLOSE_ZOOM = 16;       // at or above this, every name that fits, plus allergen badges
const MEDIUM_LABEL_LIMIT = 8;       // in between, names for only the top few restaurants
const CLUSTER_RADIUS_PX = 48;       // pins closer than this on screen join the same cluster

// The pin is drawn in a 24×36 box with its tip at the bottom centre and its round head centred
// 24 units above the tip. Labels sit just right of the head, vertically centred on it.
export const pinScale = (isSelected, isHovered) => (isSelected ? 1.35 : isHovered ? 1.2 : 1);
export const labelOffset = (scale, height) => ({ x: 12 * scale + 4, y: -24 * scale - height / 2 });
const LABEL_LINE_PX = 16;
const BADGE_ROW_PX = 18;

// The user's allergies this restaurant says it can cater to.
export const matchedAllergies = (place, allergies) => allergies.filter((a) => place.accommodates.includes(a));
export const isFullMatch = (place, allergies) =>
  allergies.length > 0 && matchedAllergies(place, allergies).length === allergies.length;

const relevance = (p) => (p.rating ?? 0) * Math.log10((p.reviewCount ?? 0) + 1);

// selected → strongest allergy match → most relevant (rating weighted by review count) → nearest.
function byPriority(selectedId, allergies) {
  return (a, b) =>
    (b.id === selectedId) - (a.id === selectedId) ||
    matchedAllergies(b, allergies).length - matchedAllergies(a, allergies).length ||
    relevance(b) - relevance(a) ||
    (a.distanceMiles ?? 1e9) - (b.distanceMiles ?? 1e9);
}

// Web Mercator world pixel coordinates — the same projection Google Maps draws with.
function toPixels({ lat, lng }, zoom) {
  const size = 256 * 2 ** zoom;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}

const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

function pinBox({ x, y }, scale) {
  return { left: x - 12 * scale, right: x + 12 * scale, top: y - 36 * scale, bottom: y };
}

function labelBox(place, point, scale, withBadges) {
  const nameWidth = Math.min(160, place.name.length * 6.4 + 4);
  // Roughly 30px per short badge, or ~110px when a single allergy is spelled out ("✓ Nut-friendly").
  const badgeWidth = withBadges && place.accommodates.length ? Math.max(110, place.accommodates.length * 30) : 0;
  const height = LABEL_LINE_PX + (withBadges && place.accommodates.length ? BADGE_ROW_PX : 0);
  const { x, y } = labelOffset(scale, height);
  const left = point.x + x;
  const top = point.y + y;
  return { left, top, right: left + Math.max(nameWidth, badgeWidth), bottom: top + height };
}

// Returns { clusters, pins, labeled, showBadges }: clusters to draw as numbered bubbles, the
// restaurants still drawn as individual pins, and the ids of the pins that get a name beside them.
export function layoutMap(places, { zoom, selectedId, allergies }) {
  const sorted = [...places].sort(byPriority(selectedId, allergies));
  const points = new Map(sorted.map((p) => [p.id, toPixels(p, zoom)]));

  let pins = sorted;
  let clusters = [];
  if (zoom <= CLUSTER_MAX_ZOOM) {
    // Greedy: each restaurant, highest priority first, joins the first cluster within reach or
    // starts its own. The selected restaurant always stays its own pin so it never disappears.
    const groups = [];
    for (const p of sorted) {
      const point = points.get(p.id);
      const group = p.id === selectedId ? null
        : groups.find((g) => !g.pinned && Math.hypot(g.x - point.x, g.y - point.y) <= CLUSTER_RADIUS_PX);
      if (group) group.members.push(p);
      else groups.push({ ...point, members: [p], pinned: p.id === selectedId });
    }
    pins = groups.filter((g) => g.members.length === 1).map((g) => g.members[0]);
    clusters = groups.filter((g) => g.members.length > 1).map((g) => ({
      id: g.members[0].id,
      members: g.members,
      position: {
        lat: g.members.reduce((sum, m) => sum + m.lat, 0) / g.members.length,
        lng: g.members.reduce((sum, m) => sum + m.lng, 0) / g.members.length,
      },
    }));
  }

  const limit = zoom <= CLUSTER_MAX_ZOOM ? 0 : zoom < CLOSE_ZOOM ? MEDIUM_LABEL_LIMIT : Infinity;
  const showBadges = zoom >= CLOSE_ZOOM;
  const pinBoxes = pins.map((p) => ({ id: p.id, ...pinBox(points.get(p.id), pinScale(p.id === selectedId, false)) }));
  const taken = [];
  const labeled = new Set();
  for (const p of pins) {
    const isSelected = p.id === selectedId;
    if (!isSelected && labeled.size >= limit) continue;
    const box = labelBox(p, points.get(p.id), pinScale(isSelected, false), showBadges);
    const collides = taken.some((t) => overlaps(box, t)) || pinBoxes.some((b) => b.id !== p.id && overlaps(box, b));
    if (isSelected || !collides) {
      labeled.add(p.id);
      taken.push(box);
    }
  }

  return { clusters, pins, labeled, showBadges };
}
