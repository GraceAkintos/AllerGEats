import { useCallback, useEffect, useState } from 'react';
import { loadFavorites, saveFavorites, toFavorite } from './favorites.js';

// Favorites for one account, newest first. Changes are saved as they happen.
export function useFavorites(userId) {
  const [favorites, setFavorites] = useState(() => loadFavorites(userId));

  useEffect(() => {
    saveFavorites(userId, favorites);
  }, [userId, favorites]);

  const isFavorite = useCallback((id) => favorites.some((f) => f.id === id), [favorites]);

  // Adds the place if it isn't saved, removes it if it is. Returns true when it was added.
  const toggleFavorite = (place) => {
    const exists = favorites.some((f) => f.id === place.id);
    setFavorites(exists ? favorites.filter((f) => f.id !== place.id) : [toFavorite(place), ...favorites]);
    return !exists;
  };

  const removeFavorite = (id) => setFavorites((prev) => prev.filter((f) => f.id !== id));

  return { favorites, isFavorite, toggleFavorite, removeFavorite };
}
