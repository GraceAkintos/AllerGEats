import { useEffect, useRef } from 'react';
import { useAllergens } from './allergens-context.js';
import { mentionedAllergies } from '../utils/menus.js';

const formatDate = (value) => new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

// The menu items in order, grouped under their menu headings.
function bySection(items) {
  const groups = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.section === item.section) last.items.push(item);
    else groups.push({ section: item.section, items: [item] });
  }
  return groups;
}

// A restaurant's scraped menu in its own panel beside the details panel, with "mentions" warnings
// for the user's allergies. Closed with ×, Escape (handled by PlacePanel) or picking another place.
export default function MenuPanel({ place, menu, allergies, onClose }) {
  const { labelFor } = useAllergens();
  const panelRef = useRef(null);

  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  const flagged = menu.items.filter((item) => mentionedAllergies(item, allergies, labelFor).length > 0).length;

  return (
    <aside className="menu-panel" id="menu-panel" ref={panelRef} tabIndex={-1} aria-labelledby="menu-panel-title">
      <div className="menu-panel__head">
        <div>
          <p className="menu-panel__eyebrow">Menu</p>
          <h2 id="menu-panel-title">{place.name}</h2>
        </div>
        <button className="place__close" type="button" aria-label="Close menu" onClick={onClose}>×</button>
      </div>

      <p className="menu-panel__source">
        Copied from their website on {formatDate(menu.scrapedAt)} and may have changed.{' '}
        {menu.menuUrl && <a href={menu.menuUrl} target="_blank" rel="noopener noreferrer">See the live menu ↗</a>}
      </p>

      {allergies.length > 0 && (
        <p className={`menu-panel__summary${flagged ? ' has-warnings' : ''}`}>
          {flagged > 0
            ? `${flagged} of ${menu.items.length} dishes mention one of your allergies.`
            : 'No dishes mention your allergies by name, but menus leave out sauces, oils and shared equipment.'}
        </p>
      )}

      {menu.analysis?.allergySummary ? (
        <div className="menu-panel__statement">
          <strong>AI allergy summary</strong>
          <p>{menu.analysis.allergySummary}</p>
        </div>
      ) : menu.allergyStatement ? (
        <blockquote className="menu-panel__statement">
          <span>What the menu says about allergies</span>
          “{menu.allergyStatement}”
        </blockquote>
      ) : null}

      {bySection(menu.items).map((group, g) => (
        <section key={g} className="menu-panel__group">
          {group.section && <h3 className="menu-panel__section">{group.section}</h3>}
          <ul className="menu-panel__items">
            {group.items.map((item, i) => {
              const mentions = mentionedAllergies(item, allergies, labelFor);
              return (
                <li key={i} className="menu-panel__item">
                  <span className="menu-panel__name">{item.name}</span>
                  {item.description && <p className="menu-panel__desc">{item.description}</p>}
                  {(item.labels || mentions.length > 0) && (
                    <div className="menu-panel__tags">
                      {item.labels && <span className="menu-panel__label" title="Printed on the restaurant's menu">{item.labels}</span>}
                      {mentions.map((id) => (
                        <span key={id} className="menu-panel__warn">⚠ {id === 'vegan' ? 'Not vegan?' : `Mentions ${labelFor(id).toLowerCase()}`}</span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <p className="menu-panel__footnote">
        Warnings are based on the words in each dish’s description. Always confirm with staff before ordering.
      </p>
    </aside>
  );
}
