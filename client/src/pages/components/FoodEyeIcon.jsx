// Food-themed show/hide icon: a covered serving dish means "hidden", a lifted cover means "visible".
export default function FoodEyeIcon({ visible }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M2.5 19h19" />
      {visible ? (
        <>
          <path d="M12 19a3 3 0 0 1 6 0" />
          <g transform="rotate(-20 4 19)">
            <path d="M4 19a8 8 0 0 1 16 0z" />
            <path d="M12 11V9.4" />
          </g>
        </>
      ) : (
        <>
          <path d="M4 19a8 8 0 0 1 16 0z" />
          <path d="M12 11V9.4" />
          <circle cx="12" cy="8.6" r=".9" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
