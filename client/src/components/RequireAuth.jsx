import { useEffect } from 'react';
import { useAuth } from './auth-context.js';
import { navigate } from '../router/navigation.js';

export default function RequireAuth({ children }) {
  const { user, loading, error, refresh } = useAuth();
  useEffect(() => {
    if (!loading && !error && !user) navigate('/login');
  }, [loading, error, user]);
  if (loading) return <p role="status">Checking your session…</p>;
  if (error) return <div role="alert"><p>{error}</p><button type="button" onClick={refresh}>Try again</button></div>;
  return user ? children : null;
}
