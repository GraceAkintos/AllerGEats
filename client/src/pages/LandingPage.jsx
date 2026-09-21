import Link from '../router/Link.jsx';
import Logo from '../components/Logo.jsx';
import PlateIllustration from '../components/PlateIllustration.jsx';

const BADGES = [
  { text: 'Peanut-free', emoji: '🥜', className: 'badge--a' },
  { text: 'Dairy-free', emoji: '🥛', className: 'badge--b' },
  { text: 'Gluten-free', emoji: '🌾', className: 'badge--c' },
  { text: 'Shellfish-free', emoji: '🦐', className: 'badge--d' },
];

const FEATURES = [
  { title: 'Tell us what you avoid', body: 'Pick your allergens once. Your profile remembers them every time you search.' },
  { title: 'See what fits', body: 'Browse restaurants matched to your profile, so you skip the places that don’t work for you.' },
  { title: 'Eat with confidence', body: 'Check allergen notes before you leave home, whether you’re dining out or hosting friends.' },
];

export default function LandingPage() {
  return (
    <div className="landing">
      <div className="landing__bg" aria-hidden="true" />

      <header className="landing__nav">
        <Logo />
      </header>

      <main>
        <section className="hero">
          <div className="hero__copy">
            <h1>Eat out without the guesswork.</h1>
            <p className="hero__lead">
              AllerG Eats matches restaurants to your food allergies and dietary preferences, so you can see what’s safe before you sit down.
              It’s made for people with allergies and for everyone who cooks, eats and celebrates with them.
            </p>
            <div className="hero__actions">
              <Link className="btn btn--primary btn--lg" to="/register">Create account</Link>
              <Link className="btn btn--secondary btn--lg" to="/login">Log in</Link>
            </div>
            <p className="hero__note">Covers 5 allergies/dietary preferences from the U.S. Big 9</p>
          </div>

          <div className="hero__visual">
            <PlateIllustration className="plate" />
            {BADGES.map((b) => (
              <span key={b.text} className={`badge ${b.className}`}>
                <span aria-hidden="true">{b.emoji}</span> {b.text}
              </span>
            ))}
          </div>
        </section>

        <section className="features" aria-label="How AllerG Eats helps">
          {FEATURES.map((f) => (
            <div key={f.title} className="features__item">
              <h2>{f.title}</h2>
              <p>{f.body}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
