import Link from '../../router/Link.jsx';
import { navigate } from '../../router/navigation.js';
import AuthLayout from '../../components/AuthLayout.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/toast-context.js';
import { useForm } from '../../utils/useForm.js';
import { validateLoginForm } from '../../utils/validators.js';

const INITIAL = { email: '', password: '' };

export default function Login() {
  const toast = useToast();
  const form = useForm(INITIAL, validateLoginForm);

  const onValid = () => {
    // No backend call yet: the UI only confirms the form is valid.
    toast.success('Login successful');
    form.reset();
    navigate('/home');
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to see restaurants that match your prefrences."
      footer={<>New here? <Link className="link" to="/register">Create an account</Link></>}
    >
      <form noValidate onSubmit={form.handleSubmit(onValid)}>
        <Field label="Email" type="email" placeholder="name@example.com" autoComplete="email" {...form.bind('email')} />
        <Field label="Password" type="password" placeholder="Enter your password" autoComplete="current-password" {...form.bind('password')} />
        <div className="form__aside">
          <Link className="link" to="/forgot-password">Forgot password?</Link>
        </div>
        <button className="btn btn--primary btn--block btn--lg" type="submit">Log in</button>
      </form>
    </AuthLayout>
  );
}
