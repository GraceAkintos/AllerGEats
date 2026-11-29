import { useRef, useState } from 'react';
import Logo from '../components/Logo.jsx';
import Field from '../components/Field.jsx';
import RestaurantPicker from '../components/RestaurantPicker.jsx';
import Link from '../router/Link.jsx';
import { useForm } from '../utils/useForm.js';
import { VERIFICATION_OPTIONS, validateVerification } from '../../../shared/restaurant-verification.mjs';

export default function RestaurantVerification() {
  const [initial] = useState(() => ({
    googlePlaceId: '',
    contactName: '', contactEmail: '',
    answers: VERIFICATION_OPTIONS.map(({ allergenId }) => ({ allergenId, isSafe: null, notes: '' })),
  }));
  const form = useForm(initial, validateVerification);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null);
  const [restaurant, setRestaurant] = useState(null);
  const chooseRestaurant = place => {
    setRestaurant(place);
    form.setField('googlePlaceId', place?.id || '');
    setError('');
  };
  const saving = useRef(false);
  const setAnswer = (allergenId, field, value) => form.setField('answers', form.values.answers.map(answer =>
    answer.allergenId === allergenId ? { ...answer, [field]: value } : answer));

  const submit = async (values) => {
    if (saving.current || !restaurant || values.googlePlaceId !== restaurant.id) return;
    saving.current = true;
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/restaurant-verifications', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Unable to submit. Please try again.');
      if (!Number.isInteger(data.verificationId) || data.status !== 'pending') throw new Error('Unexpected server response. Please try again.');
      setSubmitted(data.verificationId);
    } catch (err) {
      setError(err instanceof TypeError ? 'Cannot reach the server. Please try again.' : err.message);
    } finally {
      saving.current = false;
      setPending(false);
    }
  };

  return (
    <div className="verification">
      <header className="verification__bar"><Logo /><Link className="link" to="/">Back to AllerG Eats</Link></header>
      <main className="verification__main">
        {submitted ? (
          <section className="verification__card" role="status">
            <span className="verification__eyebrow">Pending review</span>
            <h1>Thank you for submitting</h1>
            <p>Your restaurant’s information has been received. The AllerG Eats team will review it before it appears as verified in the app.</p>
            <p className="verification__hint">Submission reference: {submitted}</p>
          </section>
        ) : (
          <section className="verification__card">
            <span className="verification__eyebrow">For restaurant owners &amp; managers</span>
            <h1>Restaurant verification</h1>
            <p className="verification__intro">Help guests understand which allergies and dietary preferences your restaurant can accommodate.</p>
            <RestaurantPicker restaurant={restaurant} onChange={chooseRestaurant} disabled={pending} />
            <form noValidate onSubmit={(event) => form.handleSubmit(submit)(event)} aria-busy={pending}>
              <fieldset className="verification__details" disabled={pending}>
                <legend>Restaurant &amp; contact details</legend>
                <Field label="Contact name (optional)" autoComplete="name" maxLength={100} {...form.bind('contactName')} />
                <Field label="Contact email" type="email" autoComplete="email" required maxLength={255} {...form.bind('contactEmail')} />
              </fieldset>
              <h2>Allergy &amp; dietary preferences</h2>
              <p className="verification__hint">Answer all five questions. Choose Safe only when your team can accommodate the requirement. Use notes to explain preparation practices, cross-contact risks, or limitations. Lactose avoidance does not mean safe for a milk allergy.</p>
              {VERIFICATION_OPTIONS.map(({ allergenId, label, hint }) => {
                const answer = form.values.answers.find(item => item.allergenId === allergenId);
                const safeError = form.bind(`safe${allergenId}`).error;
                const notesError = form.bind(`notes${allergenId}`).error;
                return (
                  <fieldset key={allergenId} className="verification__option" disabled={pending} aria-describedby={`hint-${allergenId}`}>
                    <legend>{label}</legend>
                    <p id={`hint-${allergenId}`} className="verification__hint">{hint}</p>
                    <div className="verification__choices">
                      {[true, false].map(isSafe => (
                        <label key={String(isSafe)} className={answer.isSafe === isSafe ? 'is-selected' : ''}>
                          <input type="radio" name={`safe-${allergenId}`} required checked={answer.isSafe === isSafe}
                            onChange={() => setAnswer(allergenId, 'isSafe', isSafe)}
                            aria-invalid={Boolean(safeError)} aria-describedby={safeError ? `safe-error-${allergenId}` : undefined} />
                          {isSafe ? 'Safe' : 'Not safe'}
                        </label>
                      ))}
                    </div>
                    {safeError && <p id={`safe-error-${allergenId}`} className="field__error" role="alert">{safeError}</p>}
                    <label className="verification__notes-label" htmlFor={`notes-${allergenId}`}>Notes for {label} (optional)</label>
                    <textarea id={`notes-${allergenId}`} className="user-review-form__text" rows={3} maxLength={500}
                      value={answer.notes} onChange={event => setAnswer(allergenId, 'notes', event.target.value)}
                      aria-invalid={Boolean(notesError)} aria-describedby={`notes-help-${allergenId}`} />
                    <p id={`notes-help-${allergenId}`} className="verification__hint">{notesError || `${answer.notes.length}/500 characters`}</p>
                  </fieldset>
                );
              })}
              <p className="verification__hint">By submitting, you confirm that you are authorized to provide this information for the restaurant and that it reflects your current ingredients and preparation practices. Submissions are reviewed before publication.</p>
              {error && <p className="field__error" role="alert">{error}</p>}
              {!restaurant && <p className="verification__hint">Choose and confirm your restaurant above to enable submission.</p>}
              <button className="btn btn--primary btn--block btn--lg" type="submit" disabled={pending || !restaurant}>{pending ? 'Submitting…' : 'Submit for review'}</button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
