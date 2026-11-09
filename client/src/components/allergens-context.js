import { createContext, useContext } from 'react';

// { allergens, status, labelFor }, from <AllergensProvider>: allergens is
// [{ id, allergenId, label }] once status is 'ready' (it can also be 'loading' or 'error').
export const AllergensContext = createContext(null);
export const useAllergens = () => useContext(AllergensContext);
