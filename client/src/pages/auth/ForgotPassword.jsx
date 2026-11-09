import Link from '../../router/Link.jsx';
import AuthLayout from '../../components/AuthLayout.jsx';

export default function ForgotPassword() {
  return (
    <AuthLayout title="Password recovery" subtitle="Password reset emails are not available yet."
      footer={<Link className="link" to="/login">Back to log in</Link>}>
      <p>Email recovery still needs to be configured before you can reset a forgotten password.</p>
    </AuthLayout>
  );
}
