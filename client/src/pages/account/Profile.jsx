import { useContext, useId, useState } from 'react';
import AuthLayout from '../../components/AuthLayout.jsx';
import Field from '../../components/Field.jsx';
import { PreferencesContext } from '../../components/preferences-context.js';
import { ProfileContext } from '../../components/profile-context.js';
import { useToast } from '../../components/toast-context.js';
import Link from '../../router/Link.jsx';
import { ALLERGENS } from '../../constants/allergens.js';
import { useForm } from '../../utils/useForm.js';
import { passwordChecks } from '../../utils/validators.js';
import { EMPTY_PASSWORD_CHANGE, validatePasswordChangeForm, validateProfileForm } from '../../utils/profile.js';

// Account details plus the same allergy preferences used across the app.
// Data lives only in ProfileContext/PreferencesContext for this session, like the rest of the demo.
// Once the API is connected, `profile` and `preferences.allergies` are the two things to hydrate
// from the signed-in user's record instead of starting from EMPTY_PROFILE / EMPTY_PREFERENCES.
export default function Profile() {
  const { profile, setProfile } = useContext(ProfileContext);
  const { preferences, setPreferences } = useContext(PreferencesContext);
  const toast = useToast();
  const id = useId();

  const accountForm = useForm({ ...profile, allergies: preferences.allergies }, validateProfileForm);
  const { allergies } = accountForm.values;

  const toggleAllergen = (allergen) => accountForm.setField('allergies',
    allergies.includes(allergen) ? allergies.filter((value) => value !== allergen) : [...allergies, allergen]);

  const saveAccount = ({ allergies: savedAllergies, ...accountFields }) => {
    setProfile(accountFields);
    setPreferences((prev) => ({ ...prev, allergies: savedAllergies }));
    toast.success('Profile updated');
  };

  const [editingPassword, setEditingPassword] = useState(false);
  const passwordForm = useForm(EMPTY_PASSWORD_CHANGE, validatePasswordChangeForm);

  const cancelPasswordEdit = () => {
    passwordForm.reset();
    setEditingPassword(false);
  };

  const savePassword = () => {
    toast.success('Password updated');
    cancelPasswordEdit();
  };

  return (
    <AuthLayout
      showAside={false}
      title="Your profile"
      subtitle="Update your account details and the food allergies you want us to consider."
      footer={<Link className="link" to="/home">Back to home</Link>}
    >
      <form noValidate onSubmit={accountForm.handleSubmit(saveAccount)}>
        <div className="row">
          <Field label="First name" placeholder="First name" autoComplete="given-name" {...accountForm.bind('firstName')} />
          <Field label="Last name" placeholder="Last name" autoComplete="family-name" {...accountForm.bind('lastName')} />
        </div>
        <Field label="Email" type="email" placeholder="name@example.com" autoComplete="email" {...accountForm.bind('email')} />

        <fieldset className="allergens" aria-describedby={`${id}-allergy-hint`}>
          <legend>Which food allergies should we consider?</legend>
          <p className="preferences-form__hint" id={`${id}-allergy-hint`} style={{ marginTop: '12px', marginBottom: '20px' }}>
  Select all that apply, or leave these blank.
</p>
          <div className="chips">
            {ALLERGENS.map((allergen) => (
              <label key={allergen.id} className="chip">
                <input type="checkbox" name="allergies" value={allergen.id} checked={allergies.includes(allergen.id)} onChange={() => toggleAllergen(allergen.id)} />
                <span><span aria-hidden="true">{allergen.emoji}</span> {allergen.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <button className="btn btn--primary btn--block btn--lg" type="submit">Save changes</button>
      </form>

      <h1 style={{ marginTop: '30px' , marginBottom: '30px' }}>Password</h1>

      {editingPassword ? (
        <form noValidate onSubmit={passwordForm.handleSubmit(savePassword)}>
          <Field label="New password" type="password" placeholder="Enter a new password" autoComplete="new-password" {...passwordForm.bind('newPassword')} />
          <ul className="rules" aria-label="Password requirements">
            {passwordChecks(passwordForm.values.newPassword).map((r) => (
              <li key={r.id} className={r.ok ? 'is-ok' : ''}>{r.label}</li>
            ))}
          </ul>
          <Field label="Confirm new password" type="password" placeholder="Re-enter the new password" autoComplete="new-password" {...passwordForm.bind('confirmNewPassword')} />
          <div className="row">
            <button className="btn btn--primary btn--block btn--lg" type="submit">Update password</button>
            <button className="btn btn--secondary btn--block btn--lg" type="button" onClick={cancelPasswordEdit}>Cancel</button>
          </div>
        </form>
      ) : (
        <button className="btn btn--secondary btn--block btn--lg" type="button" onClick={() => setEditingPassword(true)}>Edit password</button>
      )}
    </AuthLayout>
  );
}





// import { useContext, useId, useState } from 'react';
// import AuthLayout from '../../components/AuthLayout.jsx';
// import Field from '../../components/Field.jsx';
// import { PreferencesContext } from '../../components/preferences-context.js';
// import { ProfileContext } from '../../components/profile-context.js';
// import { useToast } from '../../components/toast-context.js';
// import Link from '../../router/Link.jsx';
// import { ALLERGENS } from '../../constants/allergens.js';
// import { useForm } from '../../utils/useForm.js';
// import { passwordChecks } from '../../utils/validators.js';
// import { EMPTY_PASSWORD_CHANGE, validatePasswordChangeForm, validateProfileForm } from '../../utils/profile.js';

// // Account details plus the same allergy preferences used across the app.
// // Data lives only in ProfileContext/PreferencesContext for this session, like the rest of the demo.
// // Once the API is connected, `profile` and `preferences.allergies` are the two things to hydrate
// // from the signed-in user's record instead of starting from EMPTY_PROFILE / EMPTY_PREFERENCES.
// export default function Profile() {
//   const { profile, setProfile } = useContext(ProfileContext);
//   const { preferences, setPreferences } = useContext(PreferencesContext);
//   const toast = useToast();
//   const id = useId();

//   const accountForm = useForm({ ...profile, allergies: preferences.allergies }, validateProfileForm);
//   const { allergies } = accountForm.values;

//   const toggleAllergen = (allergen) => accountForm.setField('allergies',
//     allergies.includes(allergen) ? allergies.filter((value) => value !== allergen) : [...allergies, allergen]);

//   const saveAccount = ({ allergies: savedAllergies, ...accountFields }) => {
//     setProfile(accountFields);
//     setPreferences((prev) => ({ ...prev, allergies: savedAllergies }));
//     toast.success('Profile updated');
//   };

//   const [editingPassword, setEditingPassword] = useState(false);
//   const passwordForm = useForm(EMPTY_PASSWORD_CHANGE, validatePasswordChangeForm);

//   const cancelPasswordEdit = () => {
//     passwordForm.reset();
//     setEditingPassword(false);
//   };

//   const savePassword = () => {
//     toast.success('Password updated');
//     cancelPasswordEdit();
//   };

//   return (
//     <AuthLayout
//       showAside={false}
//       title="Your profile"
//       subtitle="Update your account details and the food allergies you want us to consider."
//       footer={<Link className="link" to="/home">Back to home</Link>}
//     >
//       <form noValidate onSubmit={accountForm.handleSubmit(saveAccount)}>
//         <div className="row">
//           <Field label="First name" placeholder="First name" autoComplete="given-name" {...accountForm.bind('firstName')} />
//           <Field label="Last name" placeholder="Last name" autoComplete="family-name" {...accountForm.bind('lastName')} />
//         </div>
//         <Field label="Email" type="email" placeholder="name@example.com" autoComplete="email" {...accountForm.bind('email')} />

//         <fieldset className="allergens" aria-describedby={`${id}-allergy-hint`}>
//           <legend>Which food allergies should we consider?</legend>
//           <p className="preferences-form__hint" id={`${id}-allergy-hint`}>Select all that apply, or leave these blank.</p>
//           <div className="chips">
//             {ALLERGENS.map((allergen) => (
//               <label key={allergen.id} className="chip">
//                 <input type="checkbox" name="allergies" value={allergen.id} checked={allergies.includes(allergen.id)} onChange={() => toggleAllergen(allergen.id)} />
//                 <span><span aria-hidden="true">{allergen.emoji}</span> {allergen.label}</span>
//               </label>
//             ))}
//           </div>
//         </fieldset>

//         <button className="btn btn--primary btn--block btn--lg" type="submit">Save changes</button>
//       </form>

//       <h1>Password</h1>


//       {editingPassword ? (
//         <form noValidate onSubmit={passwordForm.handleSubmit(savePassword)}>
//           <Field label="New password" type="password" placeholder="Enter a new password" autoComplete="new-password" {...passwordForm.bind('newPassword')} />
//           <ul className="rules" aria-label="Password requirements">
//             {passwordChecks(passwordForm.values.newPassword).map((r) => (
//               <li key={r.id} className={r.ok ? 'is-ok' : ''}>{r.label}</li>
//             ))}
//           </ul>
//           <Field label="Confirm new password" type="password" placeholder="Re-enter the new password" autoComplete="new-password" {...passwordForm.bind('confirmNewPassword')} />
//           <div className="row">
//             <button className="btn btn--primary btn--block btn--lg" type="submit">Update password</button>
//             <button className="btn btn--secondary btn--block btn--lg" type="button" onClick={cancelPasswordEdit}>Cancel</button>
//           </div>
//         </form>
//       ) : (
//         <button className="btn btn--secondary btn--lg" type="button" onClick={() => setEditingPassword(true)}>Edit password</button>
//       )}
//     </AuthLayout>
//   );
// }
