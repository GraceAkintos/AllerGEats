import { useRef, useState } from 'react';
import Link from '../../router/Link.jsx';
import { navigate } from '../../router/navigation.js';
import AuthLayout from '../../components/AuthLayout.jsx';
import Field from '../../components/Field.jsx';
import { useAuth } from '../../components/auth-context.js';
import { useToast } from '../../components/toast-context.js';
import { useForm } from '../../utils/useForm.js';
import { authRequest } from '../../utils/auth.js';
import { passwordChecks, validateResetPasswordForm } from '../../../../shared/auth-validation.mjs';

const INITIAL = { newPassword: '', confirmNewPassword: '' };

// Opened from the link in the reset email: /reset-password?token=...
export default function ResetPassword() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') || '');
  const { refresh } = useAuth();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const form = useForm(INITIAL, validateResetPasswordForm);

  const onValid = async (values) => {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError('');
    try {
      const { message } = await authRequest('reset-password', { token, ...values });
      await refresh(); // the reset signed out every session, including this browser's
      toast.success(message);
      navigate('/login');
    } catch (err) { setError(err.message); }
    finally { submitting.current = false; setPending(false); }
  };

  const footer = <Link className="link" to="/login">Back to log in</Link>;

  if (!/^[a-f0-9]{64}$/.test(token)) {
    return (
      <AuthLayout title="Reset link not valid" subtitle="This page needs the link from your password reset email." footer={footer}>
        <Link className="btn btn--primary btn--block btn--lg" to="/forgot-password">Request a new link</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="Your new password will sign you out everywhere else." footer={footer}>
      <form noValidate onSubmit={(event) => form.handleSubmit(onValid)(event)} aria-busy={pending}>
        {error && (
          <p role="alert" style={{ color: 'var(--danger)' }}>
            <strong>{error}</strong>{' '}
            {error.includes('expired') && <Link className="link" to="/forgot-password">Request a new link</Link>}
          </p>
        )}
        <Field label="New password" type="password" placeholder="Enter a new password" autoComplete="new-password" {...form.bind('newPassword')} />
        <ul className="rules" aria-label="Password requirements">
          {passwordChecks(form.values.newPassword).map((r) => (
            <li key={r.id} className={r.ok ? 'is-ok' : ''}>{r.label}</li>
          ))}
        </ul>
        <Field label="Confirm new password" type="password" placeholder="Re-enter the new password" autoComplete="new-password" {...form.bind('confirmNewPassword')} />
        <button className="btn btn--primary btn--block btn--lg" type="submit" disabled={pending}>{pending ? 'Please wait…' : 'Update password'}</button>
      </form>
    </AuthLayout>
  );
}
