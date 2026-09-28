import { useId } from 'react';
import Field from './Field.jsx';
import { ALLERGENS } from '../../../shared/allergens.mjs';
import { useForm } from '../utils/useForm.js';
import { EMPTY_PREFERENCES, normalizePreferences, validatePreferences } from '../../../shared/preferences.mjs';

// Initial values are read on mount. The parent owns saving and navigation.
export default function PreferencesForm({ initialValues = EMPTY_PREFERENCES, onSubmit, submitLabel = 'Save changes', pending = false }) {
  const id = useId();
  const form = useForm(initialValues, validatePreferences);
  const { locationType, allergies } = form.values;

  const toggleAllergen = (allergen) => form.setField('allergies',
    allergies.includes(allergen) ? allergies.filter((value) => value !== allergen) : [...allergies, allergen]);

  return (
    <form aria-busy={pending} className="preferences-form" noValidate onSubmit={form.handleSubmit((values) => onSubmit(normalizePreferences(values)))}>
      <fieldset disabled={pending} className="preferences-form__section">
        <legend>Where would you like to eat?</legend>
        <p className="preferences-form__hint">Choose a US ZIP code or enter your city and state.</p>
        <div className="preferences-form__location-options">
          {[['zip', 'ZIP code'], ['city', 'City and state']].map(([value, label]) => (
            <label key={value}>
              <input type="radio" name={`${id}-location-type`} value={value} checked={locationType === value} onChange={() => form.setField('locationType', value)} />
              {label}
            </label>
          ))}
        </div>
        {locationType === 'zip' ? (
          <Field label="ZIP code" placeholder="60601" inputMode="numeric" autoComplete="postal-code" maxLength={5} {...form.bind('zip')} />
        ) : (
          <div className="row">
            <Field label="City" placeholder="Chicago" autoComplete="address-level2" maxLength={100} {...form.bind('city')} />
            <Field label="State abbreviation" placeholder="IL" autoComplete="address-level1" maxLength={2} {...form.bind('state')} />
          </div>
        )}
      </fieldset>

      <fieldset disabled={pending} className="allergens" aria-describedby={`${id}-allergy-hint`}>
        <legend>Which food allergies should we consider?</legend>
        <p className="preferences-form__hint" id={`${id}-allergy-hint`}>Select all that apply, or leave these blank.</p>
        <div className="chips">
          {ALLERGENS.map((allergen) => (
            <label key={allergen.id} className="chip">
              <input type="checkbox" name="allergies" value={allergen.id} checked={allergies.includes(allergen.id)} onChange={() => toggleAllergen(allergen.id)} />
              <span><span aria-hidden="true">{allergen.emoji}</span> {allergen.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <button className="btn btn--primary btn--block btn--lg" type="submit" disabled={pending}>{pending ? "Saving…" : submitLabel}</button>
    </form>
  );
}
