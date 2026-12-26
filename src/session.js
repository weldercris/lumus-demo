import { createContext, useContext } from 'react';
export const Session = createContext(null); // { user, people, partner, guests, prefs, areas, pin, signOut, reload }
export const useSession = () => useContext(Session);
