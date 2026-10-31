import { useId } from 'react';
import { useAllergens } from './allergens-context.js';

const STATUS_LABELS = {
  insufficient_information: 'Not enough information',
  cannot_accommodate: 'Cannot accommodate',
  conflicting_information: 'Conflicting information',
  stale: 'Needs an update',
};

function Notes({ title, items }) {
  const notes = Array.isArray(items) ? items.filter((item) => typeof item === 'string' && item.trim()) : [];
  if (!notes.length) return null;
  return (
    <div className="allergy-score__notes">
      <strong>{title}</strong>
      <ul>{notes.map((note, i) => <li key={i}>{note}</li>)}</ul>
    </div>
  );
}

// Frontend only: no fetching, scoring, or conversion of restaurant verification
// answers into points. Future `scores` is keyed by the app's string allergen ID:
// { nuts: { status, score, reasons: [], unknowns: [], warnings: [], calculatedAt } }.
// The future API must return expired results with status='stale'.
export default function AllergyScoreCard({ allergies = [], scores = {} }) {
  const titleId = useId();
  const { labelFor } = useAllergens();
  const selected = [...new Set(allergies)];

  return (
    <section className="place__section allergy-score" aria-labelledby={titleId}>
      <div className="allergy-score__heading">
        <h3 id={titleId}>Allergy Preparedness Score</h3>
        <span className="allergy-score__badge">Coming soon</span>
      </div>

      {selected.length === 0 ? (
        <div className="allergy-score__empty">
          <strong>Start with your allergy preferences</strong>
          <p>Select allergies or dietary preferences in the search filters to see which assessments will appear here.</p>
        </div>
      ) : (
        <ul className="allergy-score__results">
          {selected.map((id) => {
            const result = scores?.[id];
            const scored = result?.status === 'scored' && Number.isInteger(result.score) && result.score >= 0 && result.score <= 100;
            const label = scored ? 'Documented preparedness' : STATUS_LABELS[result?.status] ?? 'Awaiting assessment';
            const updated = result?.calculatedAt ? new Date(result.calculatedAt) : null;
            const hasDate = updated && !Number.isNaN(updated.getTime());
            return (
              <li key={id} className="allergy-score__result">
                <div className="allergy-score__row">
                  <strong>{labelFor(id)}</strong>
                  <span className="allergy-score__value">
                    {scored ? <><strong>{result.score}</strong><span> / 100</span></> : <span aria-label="No score available">—</span>}
                  </span>
                </div>
                <p className={`allergy-score__status${result?.status === 'cannot_accommodate' || result?.status === 'conflicting_information' ? ' has-warning' : ''}`}>{label}</p>
                <Notes title="What supports this result" items={result?.reasons} />
                <Notes title="Still unknown" items={result?.unknowns} />
                <Notes title="Important notes" items={result?.warnings} />
                {hasDate && <p className="allergy-score__date">Updated <time dateTime={updated.toISOString()}>{updated.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</time></p>}
              </li>
            );
          })}
        </ul>
      )}
      <p className="allergy-score__footnote">Scores aren’t available yet. They will describe documented preparedness, not guarantee a safe meal. Always confirm your needs with staff.</p>
    </section>
  );
}
