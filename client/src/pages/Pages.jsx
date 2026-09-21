import './pages.css';
import ToastProvider from './components/ToastProvider.jsx';
import ForgotPassword from './ForgotPassword.jsx';
import LandingPage from './LandingPage.jsx';
import Login from './Login.jsx';
import Register from './Register.jsx';
import Router from './router/Router.jsx';

const ROUTES = {
  '/': LandingPage,
  '/login': Login,
  '/register': Register,
  '/forgot-password': ForgotPassword,
};

// Render <Pages /> to show the onboarding screens.
// `extraRoutes` lets the app add its own pages, e.g. <Pages extraRoutes={{ '/restaurants': RestaurantsPage }} />
export default function Pages({ extraRoutes = {} }) {
  return (
    <ToastProvider>
      <Router routes={{ ...ROUTES, ...extraRoutes }} fallback={LandingPage} />
    </ToastProvider>
  );
}
