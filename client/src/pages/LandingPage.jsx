import Link from '../router/Link.jsx';
import Logo from '../components/Logo.jsx';
// Full-width hero background. To use a different photo, put it in src/assets and change this import.
import heroPhoto from '../assets/landing-food.jpg';

const FEATURES = [
  { title: 'Tell us what you avoid', body: 'Pick your allergens once. Your profile remembers them every time you search.' },
  { title: 'See what fits', body: 'Browse restaurants matched to your profile, so you skip the places that don’t work for you.' },
  { title: 'Eat with confidence', body: 'Check allergen notes before you leave home, whether you’re dining out or hosting friends.' },
];

export default function LandingPage() {
  return (
    <div className="landing">
      <div className="landing__bg" aria-hidden="true" />

      <section className="hero" style={{ '--hero-image': `url(${heroPhoto})` }}>
        <header className="landing__nav">
          <Logo />
          <nav className="landing__links" aria-label="Main">
            <a className="landing__link" href="#how-it-works">How it works</a>
            <a className="landing__link" href="#for-restaurants">For restaurants</a>
            <Link className="landing__link landing__link--always" to="/login">Log in</Link>
            <Link className="btn btn--primary landing__signup" to="/register">Sign up</Link>
          </nav>
        </header>

        <div className="hero__copy">
          <h1>Know before you order</h1>
          <h2>For anyone who's ever had to ask "What's in this?"</h2>
          <p className="hero__lead">
            AllerG Eats matches restaurants to your food allergies and dietary preferences, so you can see what’s safe before you sit down.
            It’s made for people with allergies and for everyone who cooks, eats and celebrates with them.
          </p>
          <div className="hero__actions">
            <Link className="btn btn--lg hero__cta" to="/home">Find restaurants</Link>
          </div>
          <p className="hero__note">Covers 5 allergies/dietary preferences from the U.S. Big 9</p>
        </div>
      </section>

      <main>

        <section className="features" id="how-it-works" aria-label="How AllerG Eats helps">
          {FEATURES.map((f) => (
            <div key={f.title} className="features__item">
              <h2>{f.title}</h2>
              <p>{f.body}</p>
            </div>
          ))}
        </section>

        <section className="landing__partner" id="for-restaurants" aria-labelledby="partner-title">
          <div>
            <h2 id="partner-title">Want to get your restaurant information verified?</h2>
            <p>Join us now in supporting your community.</p>
          </div>
          <Link className="btn btn--primary btn--lg landing__verification" to="/restaurant-verification">Restaurant verification form</Link>
        </section>
      </main>

      <footer className="footer">
        <div className="footer__inner">
          <div className="footer__top">
            <div className="footer__brand">
              <Logo />
              <p>Find restaurants that fit your food allergies and dietary preferences.</p>
            </div>

            <nav className="footer__col" aria-labelledby="footer-explore">
              <h2 id="footer-explore">Explore</h2>
              <ul>
                <li><a href="#how-it-works">How it works</a></li>
                <li><Link to="/register">Create an account</Link></li>
                <li><Link to="/login">Log in</Link></li>
                <li><Link to="/forgot-password">Forgot password</Link></li>
              </ul>
            </nav>

            <nav className="footer__col" aria-labelledby="footer-restaurants">
              <h2 id="footer-restaurants">For Restaurants</h2>
              <ul>
                <li><Link to="/restaurant-verification">Restaurant verification form</Link></li>
              </ul>
            </nav>

            <nav className="footer__col" aria-labelledby="footer-legal">
              <h2 id="footer-legal">Legal</h2>
              <ul>
                <li><Link to="/privacy">Privacy Policy</Link></li>
              </ul>
            </nav>
          </div>

          <div className="footer__bottom">
            <p>
              Always confirm allergy information with the restaurant before you eat. AllerG Eats is not a substitute
              for professional medical advice. <Link to="/privacy">Learn more.</Link>
            </p>
            <p>© {new Date().getFullYear()} AllerG Eats. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
