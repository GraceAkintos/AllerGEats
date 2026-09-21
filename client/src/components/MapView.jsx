import { useEffect, useRef } from 'react';

// Stylized stand-in for the real map: a fixed 1600 x 1000 drawing that scrolls/pans inside the page.
// Pins live inside the SVG so they stay locked to the streets. Swap this whole component for the Places API map later.
const W = 1600;
const H = 1000;
const AVENUES = [200, 480, 760, 1040, 1320]; // vertical roads
const STREETS = [180, 400, 620, 840]; // horizontal roads
const ROAD = 22;
const PARKS = new Set(['2,1', '4,3', '0,2']); // "column,row" block cells drawn as parks

const xs = [-20, ...AVENUES, W + 20];
const ys = [-20, ...STREETS, H + 20];
const BLOCKS = ys.slice(0, -1).flatMap((y0, row) =>
  xs.slice(0, -1).map((x0, col) => ({
    key: `${col},${row}`,
    x: x0 + ROAD / 2 + 8,
    y: y0 + ROAD / 2 + 8,
    w: xs[col + 1] - x0 - ROAD - 16,
    h: ys[row + 1] - y0 - ROAD - 16,
  })),
);

const ROADS = [
  ...AVENUES.map((x) => `M${x} -20V${H + 20}`),
  ...STREETS.map((y) => `M-20 ${y}H${W + 20}`),
  'M-20 940L1020 -20', // diagonal avenue
].join(' ');

const PIN = 'M0 0C-4-10-18-20-18-32a18 18 0 1 1 36 0C18-20 4-10 0 0Z';

export default function MapView({ places, selectedId, onSelect }) {
  const scrollRef = useRef(null);

  // Start centered so the pins are in view on small screens.
  useEffect(() => {
    const el = scrollRef.current;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, []);

  return (
    <div className="map" ref={scrollRef}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" role="group" aria-label="Map of restaurants near you">
        <rect className="map__land" width={W} height={H} onClick={() => onSelect(null)} />

        {BLOCKS.map((b) => (
          <rect key={b.key} className={PARKS.has(b.key) ? 'map__park' : 'map__block'} x={b.x} y={b.y} width={b.w} height={b.h} rx="14" onClick={() => onSelect(null)} />
        ))}

        <path className="map__water" d="M-50 900C300 780 600 960 900 880S1400 700 1700 760" />
        <path className="map__road-casing" d={ROADS} />
        <path className="map__road" d={ROADS} />

        <text className="map__street" x="90" y={STREETS[1] + 5}>Main St</text>
        <text className="map__street" x="1150" y={STREETS[2] + 5}>Cedar St</text>
        <text className="map__street" transform={`translate(${AVENUES[2] + 5} 90) rotate(90)`}>Oak Ave</text>

        {places.map((p) => {
          const selected = p.id === selectedId;
          const select = () => onSelect(p.id);
          return (
            <g
              key={p.id}
              className={`pin${selected ? ' is-selected' : ''}`}
              transform={`translate(${p.x} ${p.y})`}
              role="button"
              tabIndex={0}
              aria-label={`${p.name}, ${p.cuisine}`}
              aria-pressed={selected}
              onClick={(e) => {
                e.stopPropagation();
                select();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  select();
                }
              }}
            >
              <g className="pin__body">
                <path className="pin__shape" d={PIN} />
                <circle cx="0" cy="-32" r="7" fill="#fff" />
              </g>
              <text className="pin__label" y="26">{p.name}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
