import { useEffect, useState } from 'react';
import Logo from '../components/Logo.jsx';
import Link from '../router/Link.jsx';
import { VERIFICATION_OPTIONS } from '../../../shared/restaurant-verification.mjs';

function Submission({ submission }) {
  const submittedAt = submission.submittedAt ? new Date(submission.submittedAt) : null;
  const validDate = submittedAt && !Number.isNaN(submittedAt.getTime());
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=restaurant&query_place_id=${encodeURIComponent(submission.googlePlaceId)}`;

  return (
    <li>
      <article className="admin__card" aria-labelledby={`submission-${submission.id}`}>
        <div className="admin__card-heading">
          <div>
            <p className="admin__reference">Request #{submission.id}</p>
            <h2 id={`submission-${submission.id}`}>{submission.restaurantName || 'Restaurant listing'}</h2>
          </div>
          <span className="admin__status">Pending verification</span>
        </div>
        <a className="link" href={mapsUrl} target="_blank" rel="noopener noreferrer">View restaurant on Google Maps ↗</a>
        <dl className="admin__metadata">
          <div><dt>Contact name</dt><dd>{submission.contactName || 'Not provided'}</dd></div>
          <div><dt>Contact email</dt><dd><a className="link" href={`mailto:${submission.contactEmail}`}>{submission.contactEmail}</a></dd></div>
          <div><dt>Submitted</dt><dd>{validDate ? <time dateTime={submittedAt.toISOString()}>{submittedAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time> : 'Not available'}</dd></div>
          <div><dt>Google Place ID</dt><dd>{submission.googlePlaceId}</dd></div>
        </dl>
        <details className="admin__details">
          <summary>View submitted form</summary>
          <p className="admin__hint">Answers reported by the restaurant. Lactose avoidance does not mean safe for a milk allergy.</p>
          <dl className="admin__answers">
            {VERIFICATION_OPTIONS.map(({ allergenId, label, hint }) => {
              const answer = submission.answers.find(item => item.allergenId === allergenId);
              return (
                <div key={allergenId}>
                  <dt>{label}</dt>
                  <dd>
                    <p className="admin__hint">{hint}</p>
                    <strong className={answer?.isSafe === true ? 'admin__safe' : answer?.isSafe === false ? 'admin__unsafe' : ''}>
                      {answer?.isSafe === true ? 'Safe' : answer?.isSafe === false ? 'Not safe' : 'Not answered'}
                    </strong>
                    <p className="admin__notes">{answer?.notes || 'No notes provided.'}</p>
                  </dd>
                </div>
              );
            })}
          </dl>
        </details>
        <div className="admin__actions" aria-describedby="admin-actions-note">
          <button className="btn btn--primary" type="button" disabled>Approve</button>
          <button className="btn btn--secondary admin__deny" type="button" disabled>Deny</button>
        </div>
      </article>
    </li>
  );
}

export default function AdminPage() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: true, submissions: [], error: '' });

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/admin/restaurant-verifications', {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Unable to load verification requests. Please try again.');
        if (!Array.isArray(data.submissions)) throw new Error('The server returned an invalid response. Please try again.');
        if (!controller.signal.aborted) setState({ loading: false, submissions: data.submissions.filter(item => item.status === 'pending'), error: '' });
      } catch (error) {
        if (!controller.signal.aborted) setState({ loading: false, submissions: [], error: error instanceof TypeError ? 'Cannot reach the server. Please try again.' : error.message });
      }
    }
    load();
    return () => controller.abort();
  }, [attempt]);

  const refresh = () => {
    setState({ loading: true, submissions: [], error: '' });
    setAttempt(value => value + 1);
  };

  return (
    <div className="admin">
      <header className="admin__bar">
        <Logo />
        <Link className="btn btn--secondary" to="/home">← Back to map</Link>
      </header>
      <main className="admin__main">
        <span className="verification__eyebrow">Admin</span>
        <h1>Verification requests</h1>
        <p className="admin__intro">Review restaurant forms awaiting verification.</p>
        <div className="admin__toolbar">
          <p role="status">{state.loading ? 'Loading requests…' : state.error ? 'Requests unavailable' : `${state.submissions.length} pending request${state.submissions.length === 1 ? '' : 's'} · Oldest first`}</p>
          <button className="btn btn--secondary" type="button" onClick={refresh} disabled={state.loading}>Refresh</button>
        </div>
        <p id="admin-actions-note" className="admin__hint">Approval and denial actions are coming soon. The buttons are currently disabled.</p>
        <section aria-label="Pending verification requests" aria-busy={state.loading}>
          {state.error ? (
            <div className="admin__empty">
              <p role="alert">{state.error}</p>
              <button className="btn btn--secondary" type="button" onClick={refresh}>Try again</button>
            </div>
          ) : !state.loading && (state.submissions.length ? (
            <ul className="admin__list">{state.submissions.map(submission => <Submission key={submission.id} submission={submission} />)}</ul>
          ) : (
            <div className="admin__empty">
              <h2>No pending requests</h2>
              <p>New restaurant verification submissions will appear here.</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
