import { useCallback, useEffect, useMemo, useState } from 'react';
import { AllergensContext } from './allergens-context.js';
import { fetchAllergens } from '../utils/allergens.js';

// Loads the supported allergies from the allergens table once, for every page that lists them.
export default function AllergensProvider({ children }) {
  const [state, setState] = useState({ allergens: [], status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    fetchAllergens()
      .then((allergens) => { if (!cancelled) setState({ allergens, status: 'ready' }); })
      .catch((error) => {
        console.error(error);
        if (!cancelled) setState({ allergens: [], status: 'error' });
      });
    return () => { cancelled = true; };
  }, []);

  // A saved allergy that's since been removed from the table still shows by its id.
  const labelFor = useCallback(
    (id) => state.allergens.find((a) => a.id === id)?.label ?? id,
    [state.allergens],
  );

  const value = useMemo(() => ({ ...state, labelFor }), [state, labelFor]);
  return <AllergensContext.Provider value={value}>{children}</AllergensContext.Provider>;
}
