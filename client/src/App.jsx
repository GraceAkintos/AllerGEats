import { useState } from 'react';
import './styles/pages.css';
import ToastProvider from './components/ToastProvider.jsx';
import { PreferencesContext } from './components/preferences-context.js';
import { ProfileContext } from './components/profile-context.js';
import { EMPTY_PREFERENCES } from './utils/preferences.js';
import { EMPTY_PROFILE } from './utils/profile.js';
import Router from './router/Router.jsx';
import LandingPage from './pages/LandingPage.jsx';
import Login from './pages/auth/Login.jsx';
import Register from './pages/auth/Register.jsx';
import ForgotPassword from './pages/auth/ForgotPassword.jsx';
import Preferences, { AccountPreferences } from './pages/Preferences.jsx';
import Profile from './pages/account/Profile.jsx';
import RestaurantsPage from './pages/RestaurantsPage.jsx';
import HomePage from './pages/HomePage.jsx';

const ROUTES = {
  '/': LandingPage,
  '/login': Login,
  '/register': Register,
  '/forgot-password': ForgotPassword,
  '/preferences': Preferences,
  '/account/preferences': AccountPreferences,
  '/profile': Profile,
  '/restaurants': RestaurantsPage,
  '/home': HomePage,
};

export default function App() {
  const [preferences, setPreferences] = useState(EMPTY_PREFERENCES);
  const [profile, setProfile] = useState(EMPTY_PROFILE);

  return (
    <ToastProvider>
      <PreferencesContext.Provider value={{ preferences, setPreferences }}>
        <ProfileContext.Provider value={{ profile, setProfile }}>
          <Router routes={ROUTES} fallback={LandingPage} />
        </ProfileContext.Provider>
      </PreferencesContext.Provider>
    </ToastProvider>
  );
}




// import { useState } from 'react';
// import './styles/pages.css';
// import ToastProvider from './components/ToastProvider.jsx';
// import { PreferencesContext } from './components/preferences-context.js';
// import { EMPTY_PREFERENCES } from './utils/preferences.js';
// import Router from './router/Router.jsx';
// import LandingPage from './pages/LandingPage.jsx';
// import Login from './pages/auth/Login.jsx';
// import Register from './pages/auth/Register.jsx';
// import ForgotPassword from './pages/auth/ForgotPassword.jsx';
// import Preferences, { AccountPreferences } from './pages/Preferences.jsx';
// import RestaurantsPage from './pages/RestaurantsPage.jsx';
// import HomePage from './pages/HomePage.jsx';

// const ROUTES = {
//   '/': LandingPage,
//   '/login': Login,
//   '/register': Register,
//   '/forgot-password': ForgotPassword,
//   '/preferences': Preferences,
//   '/account/preferences': AccountPreferences,
//   '/restaurants': RestaurantsPage,
//   '/home': HomePage,
// };

// export default function App() {
//   const [preferences, setPreferences] = useState(EMPTY_PREFERENCES);

//   return (
//     <ToastProvider>
//       <PreferencesContext.Provider value={{ preferences, setPreferences }}>
//         <Router routes={ROUTES} fallback={LandingPage} />
//       </PreferencesContext.Provider>
//     </ToastProvider>
//   );
// }
