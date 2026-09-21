import Link from '../../router/Link.jsx';
import AuthLayout from '../../components/AuthLayout.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/toast-context.js';
import { useForm } from '../../utils/useForm.js';
import { validateForgotForm } from '../../utils/validators.js';

const INITIAL = { email: '' };

export default function ForgotPassword() {
  const toast = useToast();
  const form = useForm(INITIAL, validateForgotForm);

  const onValid = () => {
    toast.success('Password sent to your email');
    form.reset();
  };

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter the email you signed up with and we’ll send you a new password."
      footer={<>Remembered it? <Link className="link" to="/login">Back to log in</Link></>}
    >
      <form noValidate onSubmit={form.handleSubmit(onValid)}>
        <Field label="Email" type="email" placeholder="name@example.com" autoComplete="email" {...form.bind('email')} />
        <button className="btn btn--primary btn--block btn--lg" type="submit">Send password</button>
      </form>
    </AuthLayout>
  );
}
