import Logo from './Logo.jsx';

// showAside={false} renders a full-width page (logo bar on top) instead of the split layout with the side panel.
export default function AuthLayout({ title, subtitle, footer, children, showAside = true }) {
  return (
    <div className={showAside ? 'auth' : 'auth auth--full'}>
      {showAside ? (
        <aside className="auth__aside">
          <Logo />
          <div>
            <h2>Know what’s safe before you sit down.</h2>
            <p>Save your allergens/dietary prefrences once and every restaurant search starts from what’s safe for you.</p>
          </div>
        </aside>
      ) : (
        <header className="auth__bar"><Logo /></header>
      )}
      <main className="auth__main">
        <div className="auth__card">
          {showAside && <div className="auth__mobile-logo"><Logo /></div>}
          <h1>{title}</h1>
          <p className="auth__sub">{subtitle}</p>
          {children}
          <p className="auth__footer">{footer}</p>
        </div>
      </main>
    </div>
  );
}
