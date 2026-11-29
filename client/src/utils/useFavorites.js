import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../components/toast-context.js';
import {
  clearLegacyFavorites, deleteFavorite, fetchFavorites, importFavorites, loadLegacyFavorites, saveFavorite, toFavorite,
} from './favorites.js';

const IMPORT_BATCH = 20; // matches the server's limit per request

// Moves favorites saved in this browser by the older version to the account. They're only cleared
// once every batch is saved; if that fails they stay in the browser and are retried next time.
async function importLegacy(userId) {
  const legacy = loadLegacyFavorites(userId);
  if (!legacy.length) return;
  try {
    for (let i = 0; i < legacy.length; i += IMPORT_BATCH) await importFavorites(legacy.slice(i, i + IMPORT_BATCH));
    clearLegacyFavorites(userId);
  } catch { /* retried on the next load */ }
}

// Favorites for the logged-in account, newest first. Changes show immediately and are saved to
// the server; if saving fails, the list is reloaded from the server and an error is shown.
export function useFavorites(userId) {
  const toast = useToast();
  const [favorites, setFavorites] = useState([]);
  // No userId (logged-out preview): nothing to load.
  const [status, setStatus] = useState(userId ? 'loading' : 'ready'); // loading | ready | error

  const reload = useCallback(() => fetchFavorites().then((list) => {
    setFavorites(list);
    setStatus('ready');
  }), []);

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    importLegacy(userId)
      .then(() => fetchFavorites())
      .then((list) => { if (!cancelled) { setFavorites(list); setStatus('ready'); } })
      .catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; };
  }, [userId]);

  const isFavorite = useCallback((id) => favorites.some((f) => f.id === id), [favorites]);

  const onSaveFailed = (error) => {
    toast.error(error.message);
    reload().catch(() => {});
  };

  const removeFavorite = (id) => {
    setFavorites((prev) => prev.filter((f) => f.id !== id));
    deleteFavorite(id).catch(onSaveFailed);
  };

  // Adds the place if it isn't saved, removes it if it is. Returns true when it was added.
  const toggleFavorite = (place) => {
    if (favorites.some((f) => f.id === place.id)) {
      removeFavorite(place.id);
      return false;
    }
    const favorite = toFavorite(place);
    setFavorites((prev) => [favorite, ...prev.filter((f) => f.id !== place.id)]);
    saveFavorite(favorite).catch(onSaveFailed);
    return true;
  };

  return { favorites, status, isFavorite, toggleFavorite, removeFavorite };
}
