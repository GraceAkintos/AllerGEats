import { useState } from 'react';
import AuthLayout from '../../components/AuthLayout.jsx';
import Field from '../../components/Field.jsx';
import { useAuth } from '../../components/auth-context.js';
import { useToast } from '../../components/toast-context.js';
import Link from '../../router/Link.jsx';
import { navigate } from '../../router/navigation.js';
import { authRequest } from '../../utils/auth.js';
import { useForm } from '../../utils/useForm.js';
import { passwordChecks } from '../../../../shared/auth-validation.mjs';
import { EMPTY_PASSWORD_CHANGE, validatePasswordChangeForm, validateProfileForm } from '../../utils/profile.js';

const validateDeleteForm = ({ currentPassword }) => (currentPassword ? {} : { currentPassword: 'Enter your current password' });
const EMPTY_DELETE = { currentPassword: '' };

export default function Profile() {
  const { user, authenticate, deleteAccount } = useAuth();
  const [firstName = '', ...rest] = user.name.split(' ');
  const profile = { firstName, lastName: rest.join(' '), email: user.email, currentPassword: '' };
  const [pending, setPending] = useState(false);
  const toast = useToast();

  const accountForm = useForm(profile, validateProfileForm);

  const saveAccount = async (values) => {
    if (pending) return;
    setPending(true);
    try {
      const updated = await authenticate('profile', values);
      accountForm.setField('currentPassword', '');
      toast.success(updated.email !== user.email
        ? `Profile saved. We sent a verification link to ${updated.email}.`
        : 'Profile saved');
    } catch (error) { toast.error(error.message); }
    finally { setPending(false); }
  };

  const [editingPassword, setEditingPassword] = useState(false);
  const passwordForm = useForm(EMPTY_PASSWORD_CHANGE, validatePasswordChangeForm);

  const cancelPasswordEdit = () => {
    passwordForm.reset();
    setEditingPassword(false);
  };

  const savePassword = async (values) => {
    if (pending) return;
    setPending(true);
    try {
      await authenticate('password', values);
      accountForm.setField('currentPassword', '');
      cancelPasswordEdit();
      toast.success('Password updated. Other sessions have been signed out.');
    } catch (error) { toast.error(error.message); }
    finally { setPending(false); }
  };

  const resendVerification = async () => {
    if (pending) return;
    setPending(true);
    try {
      const { message } = await authRequest('resend-verification', {});
      toast.success(message);
    } catch (error) { toast.error(error.message); }
    finally { setPending(false); }
  };

  const [deleting, setDeleting] = useState(false);
  const deleteForm = useForm(EMPTY_DELETE, validateDeleteForm);
  const cancelDelete = () => {
    deleteForm.reset();
    setDeleting(false);
  };
  const confirmDelete = async (values) => {
    if (pending) return;
    setPending(true);
    try {
      const message = await deleteAccount(values);
      toast.success(message);
      navigate('/');
    } catch (error) {
      toast.error(error.message);
      setPending(false);
    }
  };

  return (
    <AuthLayout
      showAside={false}
      title="Your profile"
      subtitle="Manage your name, email, and password."
      footer={<><Link className="link" to="/home">Back to home</Link> · <Link className="link" to="/privacy">Privacy policy</Link></>}
    >
      {!user.emailVerified && (
        <div className="notice" role="status">
          <p><strong>Please verify your email.</strong> We sent a link to {user.email}. You need a verified email to post reviews.</p>
          <button className="btn btn--secondary" type="button" disabled={pending} onClick={resendVerification}>Resend verification email</button>
        </div>
      )}
      <form noValidate aria-busy={pending} onSubmit={accountForm.handleSubmit(saveAccount)}>
        <div className="row">
          <Field label="First name" placeholder="First name" autoComplete="given-name" {...accountForm.bind('firstName')} />
          <Field label="Last name" placeholder="Last name" autoComplete="family-name" {...accountForm.bind('lastName')} />
        </div>
        <Field label="Email" type="email" placeholder="name@example.com" autoComplete="email" {...accountForm.bind('email')} />

        <Field label="Current password" type="password" autoComplete="current-password" {...accountForm.bind('currentPassword')} />
        <button className="btn btn--primary btn--block btn--lg" type="submit" disabled={pending}>Save changes</button>
      </form>

      <h1 style={{ marginTop: '30px' , marginBottom: '30px' }}>Password</h1>

      {editingPassword ? (
        <form noValidate aria-busy={pending} onSubmit={passwordForm.handleSubmit(savePassword)}>
          <Field label="Current password" type="password" autoComplete="current-password" {...passwordForm.bind('currentPassword')} />
          <Field label="New password" type="password" placeholder="Enter a new password" autoComplete="new-password" {...passwordForm.bind('newPassword')} />
          <ul className="rules" aria-label="Password requirements">
            {passwordChecks(passwordForm.values.newPassword).map((r) => (
              <li key={r.id} className={r.ok ? 'is-ok' : ''}>{r.label}</li>
            ))}
          </ul>
          <Field label="Confirm new password" type="password" placeholder="Re-enter the new password" autoComplete="new-password" {...passwordForm.bind('confirmNewPassword')} />
          <div className="row">
            <button className="btn btn--primary btn--block btn--lg" type="submit" disabled={pending}>Update password</button>
            <button className="btn btn--secondary btn--block btn--lg" type="button" disabled={pending} onClick={cancelPasswordEdit}>Cancel</button>
          </div>
        </form>
      ) : (
        <button className="btn btn--secondary btn--block btn--lg" type="button" disabled={pending} onClick={() => setEditingPassword(true)}>Edit password</button>
      )}

      <h1 style={{ marginTop: '30px', marginBottom: '16px' }}>Delete account</h1>
      {deleting ? (
        <form noValidate aria-busy={pending} onSubmit={(event) => deleteForm.handleSubmit(confirmDelete)(event)}>
          <p className="auth__sub">
            This permanently deletes your account, preferences, favorites and reviews. It can’t be undone.
          </p>
          <Field label="Current password" type="password" autoComplete="current-password" {...deleteForm.bind('currentPassword')} />
          <div className="row">
            <button className="btn btn--danger btn--block btn--lg" type="submit" disabled={pending}>Delete my account</button>
            <button className="btn btn--secondary btn--block btn--lg" type="button" disabled={pending} onClick={cancelDelete}>Cancel</button>
          </div>
        </form>
      ) : (
        <button className="btn btn--danger btn--block btn--lg" type="button" disabled={pending} onClick={() => setDeleting(true)}>Delete account…</button>
      )}
    </AuthLayout>
  );
}
