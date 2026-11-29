import { useEffect, useId, useState } from 'react';
import { useAllergens } from './allergens-context.js';
import { useAuth } from './auth-context.js';
import { useToast } from './toast-context.js';
import Link from '../router/Link.jsx';
import { MAX_COMMENT_LENGTH, createUserReview, listUserReviews, validateUserReview } from '../utils/userReviews.js';

const formatDate = (timestamp) =>
  new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

function StarsDisplay({ value }) {
  return (
    <span className="stars" role="img" aria-label={`${value} out of 5 stars`}>
      {'★'.repeat(value)}
      <span className="stars__off">{'★'.repeat(5 - value)}</span>
    </span>
  );
}

function StarPicker({ value, onChange, error, describedBy }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="star-picker" role="radiogroup" aria-label="Your rating" aria-invalid={error ? 'true' : 'false'} aria-describedby={describedBy} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          className={`star-picker__star${n <= shown ? ' is-on' : ''}`}
          onMouseEnter={() => setHover(n)}
          onFocus={() => setHover(n)}
          onBlur={() => setHover(0)}
          onClick={() => onChange(n)}
        >
          ★
        </button>
      ))}
    </div>
  );
}

// Reviews written by people using AllerG Eats, shown below the Google reviews.
export default function UserReviews({ placeId }) {
  const { user } = useAuth();
  const { allergens, status: allergenStatus } = useAllergens();
  const [allergenId, setAllergenId] = useState(0);
  const toast = useToast();
  const id = useId();
  const [reviews, setReviews] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listUserReviews(placeId)
      .then((list) => { if (!cancelled) { setReviews(list); setStatus('ready'); } })
      .catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; };
  }, [placeId]);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const found = validateUserReview({ rating, comment, allergenId });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSubmitting(true);
    try {
      const review = await createUserReview(placeId, { rating, comment, allergenId });
      setReviews((prev) => [review, ...prev]);
      setRating(0);
      setComment('');
      toast.success('Review posted');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="place__section" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>User Reviews</h3>

      {user && !user.emailVerified ? (
        <p className="place__note">Verify your email address to post a review. <Link className="link" to="/profile">Go to your profile</Link> to resend the link.</p>
      ) : user ? <form className="user-review-form" noValidate onSubmit={onSubmit}>
        <div className={`field${errors.allergenId ? ' field--error' : ''}`}>
          <label htmlFor={`${id}-allergen`}>Allergy/Dietary Preference for the review</label>
          <div className="field__control">
          <select required id={`${id}-allergen`} value={allergenId || ''} disabled={submitting || allergenStatus !== 'ready'}
            aria-invalid={Boolean(errors.allergenId)} aria-describedby={errors.allergenId ? `${id}-allergen-error` : undefined}
            onChange={(e) => { setAllergenId(Number(e.target.value)); setErrors((p) => ({ ...p, allergenId: undefined })); }}>
            <option value="" disabled>Choose an allergen</option>
            {allergens.map((a) => <option key={a.allergenId} value={a.allergenId}>{a.label}</option>)}
          </select>
          <svg className="field__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
          </div>
          {errors.allergenId && <p className="field__error" id={`${id}-allergen-error`} role="alert">{errors.allergenId}</p>}
          {allergenStatus === 'error' && <p role="alert">Couldn’t load allergens. Reload to try again.</p>}
        </div>
        <div className="user-review-form__rating">
          <span className="user-review-form__label">How well did they handle your allergy/dietary preference</span>
          <StarPicker value={rating} error={errors.rating} describedBy={errors.rating ? `${id}-rating-error` : undefined} onChange={(n) => { setRating(n); setErrors((p) => ({ ...p, rating: undefined })); }} />
          {errors.rating && <p className="field__error" id={`${id}-rating-error`} role="alert">{errors.rating}</p>}
        </div>

        <div className={`field${errors.comment ? ' field--error' : ''}`}>
          <label htmlFor={`${id}-comment`}>Share your experience</label>
          <textarea
            id={`${id}-comment`}
            className="user-review-form__text"
            rows={3}
            maxLength={MAX_COMMENT_LENGTH}
            placeholder="How did the restaurant handle your food allergies?"
            value={comment}
            disabled={submitting}
            aria-invalid={errors.comment ? 'true' : 'false'}
            aria-describedby={errors.comment ? `${id}-comment-error` : undefined}
            onChange={(e) => { setComment(e.target.value); if (errors.comment) setErrors((p) => ({ ...p, comment: undefined })); }}
          />
          <div className="user-review-form__foot">
            {errors.comment ? <p className="field__error" id={`${id}-comment-error`} role="alert">{errors.comment}</p> : <span />}
            <span className="user-review-form__count">{comment.length}/{MAX_COMMENT_LENGTH}</span>
          </div>
        </div>

        <button className="btn btn--primary" type="submit" disabled={submitting || allergenStatus !== 'ready'}>{submitting ? 'Posting…' : 'Post review'}</button>
      </form> : <p className="place__note">Log in to post a review.</p>}

      {status === 'loading' && <p className="place__note">Loading reviews…</p>}
      {status === 'error' && <p className="place__note" role="alert">Couldn’t load user reviews. Please try again.</p>}
      {status === 'ready' && reviews.length === 0 && <p className="place__note">No user reviews yet. Be the first to share your experience.</p>}
      {reviews.length > 0 && (
        <ul className="reviews user-reviews">
          {reviews.map((r) => (
            <li key={r.id} className="review">
              <div className="review__top">
                <strong>{r.author}{r.userId === user?.id && <span className="review__you">You</span>}</strong>
                <span>{formatDate(r.createdAt)}</span>
              </div>
              {r.rating != null && <StarsDisplay value={r.rating} />}
              <p className="place__note">Allergen: {r.allergen}</p>
              <p>{r.comment}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
