import { useEffect } from 'react';
import { useAuth } from './auth-context.js';
import { navigate } from '../router/navigation.js';

//redirects to home if the user is signed in, otherwise renders children
export default function RedirectIfSignedIn({ children }) {
  const { user, loading } = useAuth();
  useEffect(() => {
    if (!loading && user) navigate(user.preferences ? '/home' : '/preferences');
  }, [loading, user]);
  if (loading) return <p role="status">Loading...</p>;
  return user ? null : children;
}
