import { navigate } from './navigation.js';

// Keep native anchor behavior for new tabs, downloads, and external links.
export default function Link({ to, children, onClick, ...rest }) {
  const handleClick = (event) => {
    onClick?.(event);
    const anchor = event.currentTarget;
    if (
      event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')
    ) return;

    const url = new URL(anchor.href);
    if (url.origin !== window.location.origin || url.hash) return;
    event.preventDefault();
    navigate(url.href);
  };

  return (
    <a href={to} {...rest} onClick={handleClick}>
      {children}
    </a>
  );
}
