import { useRef, useState } from 'react';
import { useAuth } from '../../components/auth-context.js';
import Link from '../../router/Link.jsx';
import { navigate } from '../../router/navigation.js';
import AuthLayout from '../../components/AuthLayout.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/toast-context.js';
import { useForm } from '../../utils/useForm.js';
import { TEST_ADMIN_SWITCH_AVAILABLE, getTestAdmin, setTestAdmin } from '../../utils/adminTestSwitch.js';
import { validateLoginForm } from '../../../../shared/auth-validation.mjs';

const INITIAL = { email: '', password: '' };

export default function Login() {
  const toast = useToast();
  const { authenticate } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const form = useForm(INITIAL, validateLoginForm);
  const [testAdmin, setTestAdminState] = useState(getTestAdmin); // TEMPORARY test switch (dev only)

  const onValid = async (values) => {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError('');
    try {
      const user = await authenticate('login', values);
      toast.success('Login successful');
      form.reset();
      navigate(user.preferences ? '/home' : '/preferences');
    } catch (err) { setError(err.message); }
    finally { submitting.current = false; setPending(false); }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to see restaurants that match your preferences."
      footer={<>New here? <Link className="link" to="/register">Create an account</Link></>}
    >
      <form noValidate onSubmit={(event) => form.handleSubmit(onValid)(event)} aria-busy={pending}>
        {error && <p role="alert">{error}</p>}
        <Field label="Email" type="email" placeholder="name@example.com" autoComplete="email" {...form.bind('email')} />
        <Field label="Password" type="password" placeholder="Enter your password" autoComplete="current-password" {...form.bind('password')} />
        <div className="form__aside">
          <Link className="link" to="/forgot-password">Forgot password?</Link>
        </div>
        {TEST_ADMIN_SWITCH_AVAILABLE && (
          <label className="admin-switch">
            <input
              type="checkbox"
              role="switch"
              checked={testAdmin}
              onChange={(e) => { setTestAdminState(e.target.checked); setTestAdmin(e.target.checked); }}
            />
            <span className="admin-switch__track" aria-hidden="true" />
            <span>Admin <small>(testing only: {testAdmin ? 'On' : 'Off'})</small></span>
          </label>
        )}
        <button className="btn btn--primary btn--block btn--lg" type="submit" disabled={pending}>{pending ? "Please wait…" : "Log in"}</button>
      </form>
    </AuthLayout>
  );
}
