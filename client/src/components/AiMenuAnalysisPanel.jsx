import { useEffect, useRef } from 'react';
import { isAnalysisFresh } from '../../../shared/menu-analysis.mjs';
import { useAllergens } from './allergens-context.js';

const STATUS_TEXT = {
  contains: 'Lists an incompatible ingredient',
  possible: 'Possible concern · AI inference',
  explicit_free_claim: 'Explicit menu label',
};

function sourceLink(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

// Why there is no analysis, by the status the server's preparation queue reports.
function statusMessage(preparation) {
  const retryTime = preparation?.retryAt
    ? new Date(preparation.retryAt).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })
    : null;
  switch (preparation?.status) {
    case 'load_error': return 'We couldn’t load the menu analysis. Please try again.';
    case 'unavailable': return 'Our app couldn’t find a readable online menu for this restaurant.';
    case 'waiting_for_budget': return `Menu analysis is paused because the daily AI request limit was reached. It will resume automatically${retryTime ? ` around ${retryTime}` : ''}.`;
    case 'budget_setup_required':
    case 'setup_required': return 'AI menu analysis isn’t set up on the server yet.';
    case 'budget_input_too_large': return 'This restaurant’s menu is too large to analyze automatically.';
    case 'busy': return 'Many restaurants are being analyzed right now. Search this area again in a few minutes.';
    case 'failed': return 'We couldn’t analyze this menu this time. It will be tried again when you search this area after 15 minutes.';
    default: return 'AI analysis isn’t available for this restaurant yet.';
  }
}

export default function AiMenuAnalysisPanel({ place, menu, preparation, allergies = [], onClose }) {
  const panelRef = useRef(null);
  const { labelFor } = useAllergens();
  useEffect(() => { panelRef.current?.focus(); }, []);

  const analysis = menu?.analysis;
  const loading = menu === undefined || ['queued', 'collecting', 'analyzing'].includes(preparation?.status);
  const message = loading ? 'Analyzing the menu, please wait…' : statusMessage(preparation);
  const known = (analysis?.items ?? []).flatMap((item) => item.findings
    .filter((finding) => finding.status !== 'unknown')
    .map((finding) => ({ ...finding, index: item.index, name: item.name })));
  const selected = new Set(allergies);
  const groups = allergies.length > 0 ? [
    { title: 'Your selected preferences', findings: known.filter((finding) => selected.has(finding.preference)) },
    { title: 'Other allergy and dietary findings', findings: known.filter((finding) => !selected.has(finding.preference)) },
  ].filter((group) => group.findings.length > 0) : [{ title: null, findings: known }];
  const sourceUrl = sourceLink(menu?.menuUrl) ?? sourceLink(menu?.websiteUrl);

  return (
    <aside className="menu-panel ai-analysis-panel" id="ai-menu-analysis-panel" ref={panelRef} tabIndex={-1}
      aria-labelledby="ai-menu-analysis-title" aria-busy={!analysis && loading}>
      <div className="menu-panel__head">
        <div>
          <p className="menu-panel__eyebrow">AI menu analysis</p>
          <h2 id="ai-menu-analysis-title">{place.name}</h2>
        </div>
        <button className="place__close" type="button" aria-label="Close AI menu analysis" onClick={onClose}>×</button>
      </div>
      {analysis ? (
        <div className="allergy-information__analysis">
          <p className="place__note">Analyzed by Gemini from the collected menu. All available allergy and dietary findings are shown.</p>
          {analysis.fromImage && <p className="allergy-information__warning">This menu was read from a photo or scanned file, so the text may contain transcription errors. Check dish details against the original menu.</p>}
          {analysis.partial && <p className="place__note">Some dishes could not be verified and are excluded from this analysis.</p>}
          {!isAnalysisFresh(menu) && <p className="allergy-information__warning">This analysis is outdated. It is not used for preference matches.</p>}
          {known.length > 0 ? (
            groups.map((group) => (
              <div className="menu-panel__group" key={group.title ?? 'all'}>
                {group.title && <h3 className="menu-panel__section">{group.title}</h3>}
                <ul className="allergy-information__findings">
                  {group.findings.map((finding) => (
                    <li key={`${finding.index}-${finding.preference}`} className={`analysis-finding is-${finding.status}`}>
                      <strong>{finding.name}</strong>
                      <span>{analysis.preferences?.find((p) => p.id === finding.preference)?.label ?? labelFor(finding.preference)} · {STATUS_TEXT[finding.status]}</span>
                      {finding.quote && <blockquote>“{finding.quote}”</blockquote>}
                      {finding.reason && <p>{finding.reason}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          ) : <p className="place__note">No supported allergy or dietary findings in the collected menu.</p>}
          <p className="allergy-information__date">Analyzed {new Date(analysis.analyzedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
        </div>
      ) : <p className="place__note" role="status">{message}</p>}
      {sourceUrl && <a className="allergy-information__source" href={sourceUrl} target="_blank" rel="noopener noreferrer">View original menu ↗</a>}
      <p className="allergy-information__footnote">Confirm ingredients and preparation procedures with restaurant staff before ordering.</p>
    </aside>
  );
}
