// Decorative plate of food drawn in SVG. Used on the landing page and the auth side panel.
export default function PlateIllustration({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 440 440" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="plate-shade" cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#E3D6FF" />
        </radialGradient>
      </defs>
      <ellipse cx="220" cy="418" rx="150" ry="12" fill="#5E37B8" opacity=".14" />
      <circle cx="220" cy="215" r="200" fill="url(#plate-shade)" stroke="#D3C1FA" strokeWidth="2" />
      <circle cx="220" cy="215" r="150" fill="#fff" stroke="#E8DDFF" strokeWidth="3" />
      <ellipse cx="180" cy="180" rx="60" ry="30" transform="rotate(-28 180 180)" fill="#7BC77E" />
      <ellipse cx="255" cy="172" rx="54" ry="26" transform="rotate(32 255 172)" fill="#5DB56A" />
      <ellipse cx="215" cy="228" rx="64" ry="28" transform="rotate(6 215 228)" fill="#93D68F" />
      <path d="M135 205l90-50M232 150l52 46M160 232l110-8" stroke="#4A9D58" strokeWidth="3" strokeLinecap="round" opacity=".55" />
      <circle cx="160" cy="262" r="27" fill="#EF5F55" />
      <circle cx="151" cy="253" r="7" fill="#fff" opacity=".45" />
      <ellipse cx="278" cy="262" rx="30" ry="40" fill="#8FBF4D" />
      <ellipse cx="278" cy="266" rx="22" ry="32" fill="#D9EE9C" />
      <circle cx="278" cy="274" r="12" fill="#8B5A3C" />
      <ellipse cx="216" cy="292" rx="34" ry="24" fill="#fff" stroke="#E8DDFF" strokeWidth="3" />
      <circle cx="216" cy="292" r="12" fill="#FFC53D" />
      <circle cx="205" cy="200" r="9" fill="#F5942E" />
      <circle cx="232" cy="212" r="9" fill="#F5942E" />
      <circle cx="190" cy="236" r="9" fill="#F5942E" />
    </svg>
  );
}
