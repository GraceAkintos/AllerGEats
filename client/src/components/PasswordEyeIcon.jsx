// Show the action: an eye to reveal the password, a crossed eye to hide it.
export default function PasswordEyeIcon({ visible }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {visible ? (
        <>
          <path d="M3 3l18 18" />
          <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
          <path d="M9.9 5.2A10.5 10.5 0 0 1 12 5c7 0 10 7 10 7a16 16 0 0 1-3.1 4.2" />
          <path d="M6.5 6.5A16.5 16.5 0 0 0 2 12s3 7 10 7a10.7 10.7 0 0 0 5.5-1.5" />
        </>
      ) : (
        <>
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}
