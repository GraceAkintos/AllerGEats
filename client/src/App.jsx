import Profile from './pages/account/Profile.jsx';
import AllergensProvider from './components/AllergensProvider.jsx';
import AuthProvider from './components/AuthProvider.jsx';
import RedirectIfSignedIn from './components/RedirectIfSignedIn.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import { useAuth } from './components/auth-context.js';
import './styles/pages.css';
import ToastProvider from './components/ToastProvider.jsx';
import { PreferencesContext } from './components/preferences-context.js';
import { EMPTY_PREFERENCES } from '../../shared/preferences.mjs';
import Router from './router/Router.jsx';
import LandingPage from './pages/LandingPage.jsx';
import Login from './pages/auth/Login.jsx';
import Register from './pages/auth/Register.jsx';
import ForgotPassword from './pages/auth/ForgotPassword.jsx';
import ResetPassword from './pages/auth/ResetPassword.jsx';
import VerifyEmail from './pages/auth/VerifyEmail.jsx';
import PrivacyPolicy from './pages/PrivacyPolicy.jsx';
import Preferences, { AccountPreferences } from './pages/Preferences.jsx';
import HomePage from './pages/HomePage.jsx';
import FavoritesPage from './pages/FavoritesPage.jsx';
import RestaurantVerification from './pages/RestaurantVerification.jsx';
import AdminPage from './pages/AdminPage.jsx';

const protectedPage = (Page) => function ProtectedPage() {
  return <RequireAuth><Page /></RequireAuth>;
};
//pages for logged out users, if already logged in it skips to the app
const guestPage = (Page) => function GuestPage() {
  return <RedirectIfSignedIn><Page /></RedirectIfSignedIn>;
};
const GuestLandingPage = guestPage(LandingPage);

// Logged-in users get the full home page; visitors see it behind a "log in or sign up" prompt.
function HomeRoute() {
  const { user, loading } = useAuth();
  if (loading) return <p role="status">Loading...</p>;
  return user ? <HomePage /> : <HomePage guest />;
}

const ROUTES = {
  '/': GuestLandingPage,
  '/login': guestPage(Login),
  '/register': guestPage(Register),
  '/forgot-password': ForgotPassword,
  '/reset-password': ResetPassword,
  '/verify-email': VerifyEmail,
  '/privacy': PrivacyPolicy,
  '/preferences': protectedPage(Preferences),
  '/account/preferences': protectedPage(AccountPreferences),
  '/profile': protectedPage(Profile),
  '/restaurant-verification': RestaurantVerification,
  '/admin': protectedPage(AdminPage),
  '/home': HomeRoute,
  '/favorites': protectedPage(FavoritesPage),
};

function AccountPages() {
  const { user, savePreferences } = useAuth();
  return (
    <PreferencesContext.Provider value={{ preferences: user?.preferences ?? EMPTY_PREFERENCES, savePreferences }}>
      <Router key={user?.id ?? 'guest'} routes={ROUTES} fallback={GuestLandingPage} />
    </PreferencesContext.Provider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AllergensProvider>
          <AccountPages />
        </AllergensProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
