import { useCallback, useMemo, useState } from 'react';

// Small form helper: values, validation, "touched" tracking and submit handling.
// Errors only show for fields the user has left (touched) or after a submit attempt.
export function useForm(initialValues, validate) {
  const [values, setValues] = useState(initialValues);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);

  const errors = useMemo(() => validate(values), [validate, values]);

  const setField = useCallback((name, value) => setValues((v) => ({ ...v, [name]: value })), []);

  const bind = (name) => ({
    name,
    value: values[name],
    error: submitted || touched[name] ? errors[name] : undefined,
    onChange: (e) => setField(name, e.target.value),
    onBlur: () => setTouched((t) => ({ ...t, [name]: true })),
  });

  const reset = useCallback(() => {
    setValues(initialValues);
    setTouched({});
    setSubmitted(false);
  }, [initialValues]);

  const handleSubmit = (onValid) => (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length > 0) {
      const form = event.currentTarget;
      requestAnimationFrame(() => form.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    onValid(values);
  };

  return { values, setField, bind, reset, handleSubmit };
}
