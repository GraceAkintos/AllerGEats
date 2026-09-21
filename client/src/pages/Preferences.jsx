import { useContext } from 'react';
import AuthLayout from '../components/AuthLayout.jsx';
import PreferencesForm from '../components/PreferencesForm.jsx';
import { PreferencesContext } from '../components/preferences-context.js';
import { useToast } from '../components/toast-context.js';
import Link from '../router/Link.jsx';
import { navigate } from '../router/navigation.js';

export default function Preferences({ mode = 'onboarding' }) {
  const { preferences, setPreferences } = useContext(PreferencesContext);
  const toast = useToast();
  const editing = mode === 'account';

  const save = (values) => {
    setPreferences(values);
    toast.success(editing ? 'Preferences updated for this session' : 'Preferences saved for this session');
    if (!editing) navigate('/home');
  };

  return (
    <AuthLayout
      showAside={!editing}
      title={editing ? 'Your preferences' : 'Make it yours'}
      subtitle={editing ? 'Update your location and the food allergies you want us to consider.' : 'Choose your location and food allergies to get started.'}
      footer={<><span>Preferences last until you refresh this demo.</span>{editing && <> <Link className="link" to="/home">Back to home</Link></>}</>}
    >
      <PreferencesForm initialValues={preferences} onSubmit={save} submitLabel={editing ? 'Save changes' : 'Continue'} />
    </AuthLayout>
  );
}

export function AccountPreferences() {
  return <Preferences mode="account" />;
}
