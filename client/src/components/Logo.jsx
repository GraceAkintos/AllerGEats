import Link from '../router/Link.jsx';
import logo from '../assets/logo.png';

// The AllerG Eats logo image (transparent background). Its height is set per page in pages.css (.logo__img).
export default function Logo() {
  return (
    <Link to="/" className="logo" aria-label="AllerG Eats home">
      <img className="logo__img" src={logo} alt="" />
    </Link>
  );
}
