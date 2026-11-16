import { useId } from 'react';
import { isMenuFresh } from '../utils/menus.js';

function sourceLink(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

// Displays collected source text; restaurant verification is shown separately.
export default function AllergyInformation({ menu }) {
  const titleId = useId();
  const loading = menu === undefined;
  const statement = typeof menu?.allergyStatement === 'string' ? menu.allergyStatement.trim() : '';
  const menuUrl = sourceLink(menu?.menuUrl);
  const websiteUrl = sourceLink(menu?.websiteUrl);
  const sourceUrl = menuUrl ?? websiteUrl;
  const collectedAt = menu?.scrapedAt ? new Date(menu.scrapedAt) : null;
  const hasDate = collectedAt && !Number.isNaN(collectedAt.getTime());
  const stale = hasDate && !isMenuFresh(menu);

  return (
    <section className="place__section allergy-information" aria-labelledby={titleId} aria-busy={loading}>
      <h3 id={titleId}>Allergy Information</h3>
      {loading ? (
        <p className="place__note" role="status">Loading allergy information…</p>
      ) : (
        <>
          {statement ? (
            <div className="allergy-information__statement">
              <strong>Published allergy statement</strong>
              <blockquote>{statement}</blockquote>
            </div>
          ) : (
            <div className="allergy-information__empty">
              <p>{menu ? 'No allergy statement found in the collected menu.' : 'Allergy information unavailable for this restaurant.'}</p>
              <p className="place__note">Gemini integration is planned for next sprint to help analyze restaurant menus for allergy-related information.</p>
            </div>
          )}
          {sourceUrl && (
            <a className="allergy-information__source" href={sourceUrl} target="_blank" rel="noopener noreferrer">
              {menuUrl ? 'View original menu' : 'Visit restaurant website'} <span aria-hidden="true">↗</span>
            </a>
          )}
          {hasDate && (
            <p className="allergy-information__date">
              Menu collected <time dateTime={collectedAt.toISOString()}>{collectedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</time>
            </p>
          )}
          {stale && <p className="allergy-information__warning">This collected information may be outdated. Check the original source for updates.</p>}
          <p className="allergy-information__footnote">Confirm ingredients and preparation procedures with restaurant staff before ordering.</p>
        </>
      )}
    </section>
  );
}
