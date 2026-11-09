export const NAVIGATION_EVENT = 'app:navigate';

export function navigate(to) {
  const url = new URL(to, window.location.href);
  if (url.origin !== window.location.origin) {
    window.location.assign(url.href);
    return;
  }
  if (url.href === window.location.href) return;
  window.history.pushState(null, '', url.pathname + url.search + url.hash);
  window.dispatchEvent(new Event(NAVIGATION_EVENT));
}
