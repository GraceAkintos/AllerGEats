// Marks a restaurant whose allergen safety was reported by the restaurant and approved by our team.
export default function VerifiedTag() {
  return (
    <span className="verified-tag" title="Allergen safety reported by the restaurant and approved by AllerG Eats">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
      Verified by restaurant
    </span>
  );
}
