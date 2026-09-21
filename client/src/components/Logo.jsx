import Link from '../router/Link.jsx';

export default function Logo({ tone = 'dark' }) {
  return (
    <Link to="/" className={`logo logo--${tone}`} aria-label="AllerG Eats home">
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <rect className="logo__tile" width="36" height="36" rx="11" />
        <circle cx="18" cy="18.5" r="9.5" fill="#fff" />
        <circle cx="18" cy="18.5" r="6" fill="none" stroke="#D3C1FA" strokeWidth="1.4" />
        <path className="logo__check" d="M14.6 18.6l2.4 2.4 4.6-4.9" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>AllerG Eats</span>
    </Link>
  );
}
