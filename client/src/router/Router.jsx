import { useLayoutEffect, useState } from 'react';
import { NAVIGATION_EVENT } from './navigation.js';

// Read clean URL paths; the frontend host must fall back to index.html.
const currentPath = () => {
  const p = window.location.pathname || '/';
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
};

export default function Router({ routes, fallback: Fallback }) {
  const [path, setPath] = useState(currentPath);

  //layout effect so the router starts listening before pages redirect, otherwise the url
  //changes but the page doesnt until you refresh
  useLayoutEffect(() => {
    const onNavigate = () => {
      setPath(currentPath());
      window.scrollTo?.(0, 0);
    };
    window.addEventListener('popstate', onNavigate);
    window.addEventListener(NAVIGATION_EVENT, onNavigate);
    return () => {
      window.removeEventListener('popstate', onNavigate);
      window.removeEventListener(NAVIGATION_EVENT, onNavigate);
    };
  }, []);

  const Page = routes[path] ?? Fallback;
  return <Page />;
}
