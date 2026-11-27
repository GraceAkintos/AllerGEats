import { useCallback, useEffect, useMemo, useState } from 'react';
import { AllergensContext } from './allergens-context.js';
import { fetchAllergens } from '../utils/allergens.js';

// Loads the supported allergies from the allergens table once, for every page that lists them.
export default function AllergensProvider({ children }) {
  const [state, setState] = useState({ allergens: [], status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetchAllergens({ signal: controller.signal })
      .then((allergens) => { if (!controller.signal.aborted) setState({ allergens, status: 'ready' }); })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error(error);
          setState({ allergens: [], status: 'error' });
        }
      });
    return () => controller.abort();
  }, []);

  // A saved allergy that's since been removed from the table still shows by its id.
  const labelFor = useCallback(
    (id) => state.allergens.find((a) => a.id === id)?.label ?? id,
    [state.allergens],
  );

  const value = useMemo(() => ({ ...state, labelFor }), [state, labelFor]);
  return <AllergensContext.Provider value={value}>{children}</AllergensContext.Provider>;
}
