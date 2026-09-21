import { useEffect, useState } from 'react';

// Hash router (#/login). It never needs server or Vite config, so it works from inside this folder.
const currentPath = () => {
  const p = window.location.hash.replace(/^#/, '') || '/';
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
};

export default function Router({ routes, fallback: Fallback }) {
  const [path, setPath] = useState(currentPath);

  useEffect(() => {
    const onHashChange = () => {
      setPath(currentPath());
      window.scrollTo?.(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const Page = routes[path] ?? Fallback;
  return <Page />;
}
