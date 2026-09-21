import Link from '../router/Link.jsx';
import logo from '../assets/logo.png';

export default function Logo() {
  return (
    <Link to="/" className="logo" aria-label="AllerG Eats home">
      <img className="logo__img" src={logo} alt="" />
    </Link>
  );
}
