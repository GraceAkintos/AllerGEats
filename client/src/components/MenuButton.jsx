import { isMenuFresh } from '../utils/menus.js';

// The details panel's "View menu" button. A fresh scraped menu opens the menu panel (onOpen);
// otherwise it links to the live menu, or failing that the restaurant's website.
export default function MenuButton({ menu, website, isOpen, onOpen, buttonRef }) {
  if (menu === undefined) return null; // still loading
  const hasScraped = menu?.source === 'scraped' && menu.items.length > 0 && isMenuFresh(menu);
  const link = menu?.menuUrl ?? null;
  const fallbackWebsite = menu?.websiteUrl ?? website ?? null;

  if (hasScraped) {
    return (
      <button className="btn btn--secondary menu-button" type="button" ref={buttonRef} aria-expanded={isOpen} aria-controls="menu-panel" onClick={onOpen}>
        {isOpen ? 'Menu open' : 'View menu'}
      </button>
    );
  }
  if (!link && !fallbackWebsite) return null;
  return (
    <a className="btn btn--secondary menu-button" href={link ?? fallbackWebsite} target="_blank" rel="noopener noreferrer">
      {link ? 'View menu' : 'Visit website'} <span aria-hidden="true">↗</span>
    </a>
  );
}
