import Logo from './Logo.jsx';
import PlateIllustration from './PlateIllustration.jsx';

export default function AuthLayout({ title, subtitle, footer, children }) {
  return (
    <div className="auth">
      <aside className="auth__aside">
        <Logo tone="light" />
        <div>
          <h2>Know what’s safe before you sit down.</h2>
          <p>Save your allergens/dietary prefrences once and every restaurant search starts from what’s safe for you.</p>
        </div>
        <PlateIllustration className="auth__plate" />
      </aside>
      <main className="auth__main">
        <div className="auth__card">
          <div className="auth__mobile-logo"><Logo /></div>
          <h1>{title}</h1>
          <p className="auth__sub">{subtitle}</p>
          {children}
          <p className="auth__footer">{footer}</p>
        </div>
      </main>
    </div>
  );
}
