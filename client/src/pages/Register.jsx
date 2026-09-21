import Link from './router/Link.jsx';
import AuthLayout from './components/AuthLayout.jsx';
import Field from './components/Field.jsx';
import { useToast } from './components/toast-context.js';
import { ALLERGENS } from './constants.js';
import { useForm } from './utils/useForm.js';
import { passwordChecks, validateRegisterForm } from './utils/validators.js';

const INITIAL = { firstName: '', lastName: '', email: '', password: '', confirmPassword: '', allergies: [] };

export default function Register() {
  const toast = useToast();
  const form = useForm(INITIAL, validateRegisterForm);
  const { allergies, password } = form.values;

  const toggleAllergen = (id) =>
    form.setField('allergies', allergies.includes(id) ? allergies.filter((a) => a !== id) : [...allergies, id]);

  const onValid = () => {
    toast.success('Registered successfully');
    form.reset();
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Tell us your name and the foods you avoid."
      footer={<>Already have an account? <Link className="link" to="/login">Log in</Link></>}
    >
      <form noValidate onSubmit={form.handleSubmit(onValid)}>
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

        <fieldset className="allergens">
          <legend>Food allergies <span>(optional)</span></legend>
          <div className="chips">
            {ALLERGENS.map((a) => (
              <label key={a.id} className="chip">
                <input type="checkbox" checked={allergies.includes(a.id)} onChange={() => toggleAllergen(a.id)} />
                <span><span aria-hidden="true">{a.emoji}</span> {a.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <button className="btn btn--primary btn--block btn--lg" type="submit">Create account</button>
      </form>
    </AuthLayout>
  );
}
