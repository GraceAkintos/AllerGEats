import { useRef, useState } from 'react';
import { useAuth } from '../../components/auth-context.js';
import Link from '../../router/Link.jsx';
import { navigate } from '../../router/navigation.js';
import AuthLayout from '../../components/AuthLayout.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/toast-context.js';
import { useForm } from '../../utils/useForm.js';
import { passwordChecks, validateRegisterForm } from '../../../../shared/auth-validation.mjs';

const INITIAL = { firstName: '', lastName: '', email: '', password: '', confirmPassword: '' };

export default function Register() {
  const toast = useToast();
  const { authenticate } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const form = useForm(INITIAL, validateRegisterForm);
  const { password } = form.values;

  const onValid = async (values) => {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError('');
    try {
      await authenticate('register', values);
      toast.success('Account created. Check your email for a verification link, then choose your preferences.');
      form.reset();
      navigate('/preferences');
    } catch (err) { setError(err.message); }
    finally { submitting.current = false; setPending(false); }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Enter your account details. You will choose your food preferences next."
      footer={<>Already have an account? <Link className="link" to="/login">Log in</Link></>}
    >
      <form noValidate onSubmit={(event) => form.handleSubmit(onValid)(event)} aria-busy={pending}>
        {error && <p role="alert" style={{ color: 'var(--danger)' }}><strong>{error}</strong></p>}
        <div className="row">
          <Field label="First name" placeholder="First name" autoComplete="given-name" {...form.bind('firstName')} />
          <Field label="Last name" placeholder="Last name" autoComplete="family-name" {...form.bind('lastName')} />
        </div>
        <Field label="Email" type="email" placeholder="name@example.com" autoComplete="email" {...form.bind('email')} />
        <Field label="Password" type="password" placeholder="Create a password" autoComplete="new-password" {...form.bind('password')} />
        <ul className="rules" aria-label="Password requirements">
          {passwordChecks(password).map((r) => (
            <li key={r.id} className={r.ok ? 'is-ok' : ''}>{r.label}</li>
          ))}
        </ul>
        <Field label="Confirm password" type="password" placeholder="Re-enter your password" autoComplete="new-password" {...form.bind('confirmPassword')} />

        <button className="btn btn--primary btn--block btn--lg" type="submit" disabled={pending}>{pending ? "Please wait…" : "Create account"}</button>
        <p className="auth__sub" style={{ marginTop: '12px', fontSize: '13px' }}>
          By creating an account, you agree to our <Link className="link" to="/privacy">Privacy Policy</Link>.
        </p>
      </form>
    </AuthLayout>
  );
}
