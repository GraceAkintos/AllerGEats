import Logo from '../components/Logo.jsx';
import { useAuth } from '../components/auth-context.js';
import Link from '../router/Link.jsx';

const UPDATED = 'November 28, 2026';

// Keep this in step with what the app actually stores and shares. If a feature starts collecting
// something new (or sending data to a new service), update the matching section and the date.
export default function PrivacyPolicy() {
  const { user } = useAuth();
  return (
    <div className="favs">
      <header className="favs__bar">
        <div className="home__brand"><Logo /></div>
        <Link className="btn btn--secondary" to={user ? '/home' : '/'}>← Back</Link>
      </header>

      <main className="favs__main legal">
        <h1>Privacy Policy</h1>
        <p className="favs__summary">Last updated {UPDATED}</p>

        <p>
          AllerG Eats is a student project built for CSC 450. It helps people find restaurants that fit their food
          allergies and dietary preferences. This page explains what information the app collects, why, and what
          you can do about it.
        </p>

        <h2>What we collect</h2>
        <ul>
          <li><strong>Account details:</strong> your name and email address. Your password is never stored; we keep only a one-way, salted hash of it.</li>
          <li><strong>Allergies and dietary preferences</strong> you choose, plus your preferred city or ZIP code. Allergy information is health-related, so we use it only to filter and sort restaurants for you.</li>
          <li><strong>Favorites:</strong> the restaurants you save, with a short copy of each one’s name, address, rating and verification status.</li>
          <li><strong>Reviews</strong> you post, including the rating, comment, allergen and date.</li>
          <li><strong>Login sessions:</strong> a cookie that keeps you signed in for up to 7 days. It is only used for signing in, not for tracking or advertising.</li>
          <li><strong>Restaurant verification forms:</strong> if you submit one for a restaurant, the contact name and email you enter, along with your allergen answers.</li>
        </ul>

        <h2>What others can see</h2>
        <p>
          Reviews are public: anyone using AllerG Eats can see your review along with the name on your account.
          Your email address, preferences and favorites are never shown to other users.
        </p>

        <h2>Services we use</h2>
        <ul>
          <li><strong>Google Maps and Places</strong> show the map and find restaurants. Your searches and the location you search near are sent to Google from your browser, under <a className="link" href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google’s Privacy Policy</a>.</li>
          <li><strong>Gmail</strong> sends our account emails (email verification and password resets), so your email address and the message pass through Google’s mail service.</li>
          <li><strong>Firecrawl and Google Gemini</strong> read and analyze restaurant websites and menus. Only restaurant information is sent to them, never your account details or allergies.</li>
        </ul>
        <p>We do not sell your information, show ads, or use analytics or tracking tools.</p>

        <h2>How long we keep it</h2>
        <ul>
          <li>Your account information, preferences, favorites and reviews are kept until you delete your account.</li>
          <li>Login sessions expire after 7 days, password reset links after 30 minutes, and verification links after 24 hours. Expired ones are removed from our database automatically.</li>
        </ul>

        <h2>Your choices</h2>
        <ul>
          <li>Change your name, email, password and preferences at any time from your profile.</li>
          <li>Remove favorites whenever you like.</li>
          <li>
            Delete your account from your <Link className="link" to="/profile">profile page</Link>. This permanently removes your
            account, preferences, favorites, reviews and sessions.
          </li>
        </ul>

        <h2>Security</h2>
        <p>
          Passwords are hashed, login cookies can’t be read by page scripts, and email links are single-use and stored only
          in hashed form. No system is perfectly secure, so please use a password you don’t use anywhere else.
        </p>

        <h2>Important note about allergy information</h2>
        <p>
          AllerG Eats is a class project, not a medical service. Allergy and menu information can be incomplete or wrong,
          including AI-generated findings. Always confirm with the restaurant before you eat.
        </p>

        <h2>Children</h2>
        <p>AllerG Eats is not intended for children under 13, and we don’t knowingly collect their information.</p>

        <h2>Contact</h2>
        <p>
          Questions about this policy or your data? Reply to any email you’ve received from AllerG Eats, or contact
          the AllerG Eats project team (CSC 450, Group 3).
        </p>
      </main>
    </div>
  );
}
