import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthContext } from './auth-context.js';
import { authRequest } from '../utils/auth.js';

export default function AuthProvider({ children }) {
  const [session, setSession] = useState({ user: null, loading: true, error: '' });
  // Ignore an old session lookup if login/logout has happened in the meantime.
  const requestId = useRef(0);
  const refresh = useCallback(() => {
    const id = ++requestId.current;
    return authRequest('me').then(({ user }) => {
      if (id === requestId.current) setSession({ user, loading: false, error: '' });
    }).catch(error => {
      if (id === requestId.current) {
        setSession({ user: null, loading: false, error: error.status === 401 ? '' : error.message });
      }
    });
  }, []);

  useEffect(() => {
    refresh();
    return () => { requestId.current += 1; };
  }, [refresh]);

  const authenticate = async (path, values) => {
    const { user } = await authRequest(path, values);
    requestId.current += 1;
    setSession({ user, loading: false, error: '' });
    return user;
  };
  const savePreferences = async (values) => {
    const { user } = await authRequest('preferences', values);
    requestId.current += 1;
    setSession({ user, loading: false, error: '' });
  };
  const logout = async () => {
    await authRequest('logout', {});
    requestId.current += 1;
    setSession({ user: null, loading: false, error: '' });
  };
  const deleteAccount = async (values) => {
    const { message } = await authRequest('delete-account', values);
    requestId.current += 1;
    setSession({ user: null, loading: false, error: '' });
    return message;
  };
  return <AuthContext.Provider value={{ ...session, refresh, authenticate, logout, savePreferences, deleteAccount }}>{children}</AuthContext.Provider>;
}
