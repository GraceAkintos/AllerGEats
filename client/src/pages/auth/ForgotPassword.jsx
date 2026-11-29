import { useRef, useState } from 'react';
import Link from '../../router/Link.jsx';
import AuthLayout from '../../components/AuthLayout.jsx';
import Field from '../../components/Field.jsx';
import { useForm } from '../../utils/useForm.js';
import { authRequest } from '../../utils/auth.js';
import { validateForgotPasswordForm } from '../../../../shared/auth-validation.mjs';

const INITIAL = { email: '' };

export default function ForgotPassword() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const submitting = useRef(false);
  const form = useForm(INITIAL, validateForgotPasswordForm);

  const onValid = async (values) => {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError('');
    try {
      const { message } = await authRequest('forgot-password', values);
      setSent(message);
    } catch (err) { setError(err.message); }
    finally { submitting.current = false; setPending(false); }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter the email you signed up with and we'll send you a link to choose a new password."
      footer={<Link className="link" to="/login">Back to log in</Link>}
    >
      {sent ? (
        <>
          <p role="status">{sent}</p>
          <p className="auth__sub">Didn't get it? Check your spam folder, or{' '}
            <button className="link" type="button" onClick={() => { setSent(''); form.reset(); }}>try again</button>.
          </p>
        </>
      ) : (
        <form noValidate onSubmit={(event) => form.handleSubmit(onValid)(event)} aria-busy={pending}>
          {error && <p role="alert" style={{ color: 'var(--danger)' }}><strong>{error}</strong></p>}
          <Field label="Email" type="email" placeholder="name@example.com" autoComplete="email" {...form.bind('email')} />
          <button className="btn btn--primary btn--block btn--lg" type="submit" disabled={pending}>{pending ? 'Please wait…' : 'Send reset link'}</button>
        </form>
      )}
    </AuthLayout>
  );
}
