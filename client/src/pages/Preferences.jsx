import { useContext, useRef, useState } from 'react';
import AuthLayout from '../components/AuthLayout.jsx';
import PreferencesForm from '../components/PreferencesForm.jsx';
import { PreferencesContext } from '../components/preferences-context.js';
import { useToast } from '../components/toast-context.js';
import Link from '../router/Link.jsx';
import { navigate } from '../router/navigation.js';

export default function Preferences({ mode = 'onboarding' }) {
  const { preferences, savePreferences } = useContext(PreferencesContext);
  const toast = useToast();
  const editing = mode === 'account';

  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const save = async (values) => {
    if (saving.current) return;
    saving.current = true;
    setPending(true);
    setError('');
    try {
      await savePreferences(values);
      toast.success(editing ? 'Preferences updated' : 'Preferences saved');
      if (!editing) navigate('/home');
    } catch (err) {
      setError(err.message);
      if (err.status === 401) navigate('/login');
    } finally { saving.current = false; setPending(false); }
  };

  return (
    <AuthLayout
      showAside={!editing}
      title={editing ? 'Your preferences' : 'Make it yours'}
      subtitle={editing ? 'Update your location and the food allergies you want us to consider.' : 'Choose your location and food allergies to get started.'}
      footer={<><span>Your preferences are saved to your account.</span>{editing && <> <Link className="link" to="/home">Back to home</Link></>}</>}
    >
      {error && <p role="alert">{error}</p>}
      <PreferencesForm initialValues={preferences} pending={pending} onSubmit={values => save(values)} submitLabel={editing ? 'Save changes' : 'Continue'} />
    </AuthLayout>
  );
}

export function AccountPreferences() {
  return <Preferences mode="account" />;
}
