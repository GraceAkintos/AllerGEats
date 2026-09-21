// Plain anchor pointing at a hash route, e.g. <Link to="/login"> -> href="#/login".
export default function Link({ to, children, ...rest }) {
  return (
    <a href={`#${to}`} {...rest}>
      {children}
    </a>
  );
}
