import { useEffect, useRef, useState } from 'react';
import Link from '../../router/Link.jsx';
import AuthLayout from '../../components/AuthLayout.jsx';
import { useAuth } from '../../components/auth-context.js';
import { authRequest } from '../../utils/auth.js';

// Opened from the link in the verification email: /verify-email?token=...
// Works whether or not the person is logged in on this device.
export default function VerifyEmail() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') || '');
  const valid = /^[a-f0-9]{64}$/.test(token);
  const { user, refresh } = useAuth();
  const [result, setResult] = useState(valid
    ? { status: 'pending', message: 'Verifying your email address…' }
    : { status: 'error', message: 'This page needs the link from your verification email.' });
  // A link works once, so make sure it's only sent once (React runs effects twice in development).
  const started = useRef(false);

  useEffect(() => {
    if (!valid || started.current) return;
    started.current = true;
    authRequest('verify-email', { token })
      .then(({ message }) => {
        setResult({ status: 'done', message });
        return refresh();
      })
      .catch((error) => setResult({ status: 'error', message: error.message }));
  }, [valid, token, refresh]);

  const next = user
    ? <Link className="btn btn--primary btn--block btn--lg" to={result.status === 'error' ? '/profile' : '/home'}>{result.status === 'error' ? 'Go to your profile' : 'Continue to AllerG Eats'}</Link>
    : <Link className="btn btn--primary btn--block btn--lg" to="/login">Log in</Link>;

  return (
    <AuthLayout
      title={result.status === 'done' ? 'Email verified' : result.status === 'error' ? 'Couldn’t verify email' : 'Verifying email'}
      subtitle={result.message}
      footer={<Link className="link" to="/">Back to AllerG Eats</Link>}
    >
      {result.status !== 'pending' && next}
    </AuthLayout>
  );
}
