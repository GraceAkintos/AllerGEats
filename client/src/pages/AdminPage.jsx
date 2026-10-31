import { useEffect, useRef, useState } from 'react';
import Logo from '../components/Logo.jsx';
import Link from '../router/Link.jsx';
import { VERIFICATION_OPTIONS } from '../../../shared/restaurant-verification.mjs';
import { useToast } from '../components/toast-context.js';

function SubmissionDate({ value }) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? <time dateTime={date.toISOString()}>{date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
    : 'Not available';
}

function Submission({ submission, review, onReview }) {
  const saving = Boolean(review.status);
  const reviewingThis = review.id === submission.id;
  const pending = submission.status === 'pending';
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=restaurant&query_place_id=${encodeURIComponent(submission.googlePlaceId)}`;

  return (
    <li>
      <article className="admin__card" aria-labelledby={`submission-${submission.id}`}>
        <div className="admin__card-heading">
          <div>
            <p className="admin__reference">Request #{submission.id}</p>
            <h2 id={`submission-${submission.id}`}>{submission.restaurantName || 'Restaurant listing'}</h2>
          </div>
          <span className={`admin__status admin__status--${submission.status}`}>
            {pending ? 'Pending verification' : submission.status === 'approved' ? 'Approved' : 'Denied'}
          </span>
        </div>
        <a className="link" href={mapsUrl} target="_blank" rel="noopener noreferrer">View restaurant on Google Maps ↗</a>
        <dl className="admin__metadata">
          <div><dt>Contact name</dt><dd>{submission.contactName || 'Not provided'}</dd></div>
          <div><dt>Contact email</dt><dd><a className="link" href={`mailto:${submission.contactEmail}`}>{submission.contactEmail}</a></dd></div>
          <div><dt>Submitted</dt><dd><SubmissionDate value={submission.submittedAt} /></dd></div>
          {!pending && <div><dt>Reviewed</dt><dd><SubmissionDate value={submission.reviewedAt} /></dd></div>}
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
        {pending && <div className="admin__actions" aria-busy={saving && reviewingThis}>
          <button className="btn btn--primary" type="button" disabled={saving} onClick={() => onReview(submission.id, 'approved')}>
            {reviewingThis && review.status === 'approved' ? 'Approving…' : 'Approve'}
          </button>
          <button className="btn btn--secondary admin__deny" type="button" disabled={saving} onClick={() => onReview(submission.id, 'rejected')}>
            {reviewingThis && review.status === 'rejected' ? 'Denying…' : 'Deny'}
          </button>
        </div>}
        {reviewingThis && review.error && <p className="field__error" role="alert">{review.error}</p>}
      </article>
    </li>
  );
}

export default function AdminPage() {
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState('pending');
  const [accessDenied, setAccessDenied] = useState(false);
  const [state, setState] = useState({ loading: true, submissions: [], error: '' });
  const [review, setReview] = useState({ id: null, status: '', error: '' });
  const reviewing = useRef(false);
  const toast = useToast();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/admin/restaurant-verifications?view=${view}`, {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (response.status === 403) {
          if (!controller.signal.aborted) {
            setAccessDenied(true);
            setState({ loading: false, submissions: [], error: '' });
          }
          return;
        }
        if (!response.ok) throw new Error(data.message || 'Unable to load verification requests. Please try again.');
        if (!Array.isArray(data.submissions)) throw new Error('The server returned an invalid response. Please try again.');
        if (!controller.signal.aborted) setState({ loading: false, submissions: data.submissions, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) setState({ loading: false, submissions: [], error: error instanceof TypeError ? 'Cannot reach the server. Please try again.' : error.message });
      }
    }
    load();
    return () => controller.abort();
  }, [attempt, view]);

  const changeView = (nextView) => {
    if (reviewing.current || nextView === view) return;
    setState({ loading: true, submissions: [], error: '' });
    setReview({ id: null, status: '', error: '' });
    setView(nextView);
  };

  const onTabKeyDown = (event) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    if (reviewing.current) return;
    const nextView = event.key === 'Home' ? 'pending' : event.key === 'End' ? 'history' : view === 'pending' ? 'history' : 'pending';
    changeView(nextView);
    document.getElementById(`admin-tab-${nextView}`)?.focus();
  };

  const refresh = () => {
    if (reviewing.current) return;
    setReview({ id: null, status: '', error: '' });
    setState({ loading: true, submissions: [], error: '' });
    setAttempt(value => value + 1);
  };

  const reviewSubmission = async (id, status) => {
    if (reviewing.current) return;
    reviewing.current = true;
    setReview({ id, status, error: '' });
    try {
      const response = await fetch(`/api/admin/restaurant-verifications/${id}/review`, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 403 && data.code === 'ADMIN_REQUIRED') {
        setAccessDenied(true);
        setState({ loading: false, submissions: [], error: '' });
        setReview({ id: null, status: '', error: '' });
        return;
      }
      if (!response.ok) throw new Error(data.message || 'Unable to save this decision. Please try again.');
      if (data.verificationId !== id || data.status !== status) throw new Error('Unexpected server response. Refresh the list to check this request.');
      setState(current => ({ ...current, submissions: current.submissions.filter(submission => submission.id !== id) }));
      setReview({ id: null, status: '', error: '' });
      toast.success(`Request #${id} ${status === 'approved' ? 'approved' : 'denied'}.`);
    } catch (error) {
      setReview({ id, status: '', error: error instanceof TypeError ? 'Cannot reach the server. Please try again.' : error.message });
    } finally {
      reviewing.current = false;
    }
  };

  return (
    <div className="admin">
      <header className="admin__bar">
        <Logo />
        <Link className="btn btn--secondary" to="/home">← Back to map</Link>
      </header>
      <main className="admin__main">
        {accessDenied ? (
          <section className="admin__denied" aria-labelledby="admin-denied-title">
            <div className="admin__denied-icon">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="5" y="10" width="14" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
              </svg>
            </div>
            <span className="verification__eyebrow">Administrator access required</span>
            <h1 id="admin-denied-title">Access denied</h1>
            <p>You’re signed in, but your account doesn’t have permission to review restaurant verification requests.</p>
            <Link className="btn btn--primary" to="/home">Return to map</Link>
          </section>
        ) : (
          <>
            <span className="verification__eyebrow">Admin</span>
            <h1>Verification requests</h1>
            <p className="admin__intro">Review pending restaurant forms and view past decisions.</p>
            <div className="admin__tabs" role="tablist" aria-label="Verification requests">
              {['pending', 'history'].map(tab => (
                <button key={tab} id={`admin-tab-${tab}`} className="admin__tab" type="button" role="tab"
                  aria-selected={view === tab} aria-controls="admin-requests-panel" tabIndex={view === tab ? 0 : -1}
                  disabled={Boolean(review.status)} onClick={() => changeView(tab)} onKeyDown={onTabKeyDown}>
                  {tab === 'pending' ? 'Pending requests' : 'History'}
                </button>
              ))}
            </div>
            <div className="admin__toolbar">
              <p role="status">{state.loading ? (view === 'history' ? 'Loading history…' : 'Loading requests…') : state.error ? 'Requests unavailable' : `${state.submissions.length} ${view === 'history' ? 'reviewed' : 'pending'} request${state.submissions.length === 1 ? '' : 's'} · ${view === 'history' ? 'Most recently reviewed first' : 'Oldest first'}`}</p>
              <button className="btn btn--secondary" type="button" onClick={refresh} disabled={state.loading || Boolean(review.status)}>Refresh</button>
            </div>
            <section id="admin-requests-panel" role="tabpanel" aria-labelledby={`admin-tab-${view}`} aria-busy={state.loading} tabIndex={0}>
              {state.error ? (
                <div className="admin__empty">
                  <p role="alert">{state.error}</p>
                  <button className="btn btn--secondary" type="button" onClick={refresh}>Try again</button>
                </div>
              ) : !state.loading && (state.submissions.length ? (
                <ul className="admin__list">{state.submissions.map(submission => <Submission key={submission.id} submission={submission} review={review} onReview={reviewSubmission} />)}</ul>
              ) : (
                <div className="admin__empty">
                  <h2>{view === 'history' ? 'No review history yet' : 'No pending requests'}</h2>
                  <p>{view === 'history' ? 'Approved and denied forms will appear here after an admin reviews them.' : 'New restaurant verification submissions will appear here.'}</p>
                </div>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
