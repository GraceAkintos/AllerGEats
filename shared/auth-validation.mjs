// Pure validation helpers. Every validator returns an error message, or '' when the value is valid.

const NAME_RE = /^\p{L}+(?:[ '’-]\p{L}+)*$/u;
const EMAIL_LOCAL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const DOMAIN_LABEL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const EMAIL_HINT = 'Enter a valid email address, like name@example.com';

export function validateName(value, label) {
  const v = value.trim();
  if (!v) return `${label} is required`;
  if (v.length < 2) return `${label} must be at least 2 characters`;
  if (v.length > 40) return `${label} must be 40 characters or fewer`;
  if (!NAME_RE.test(v)) return `${label} can only contain letters, spaces, hyphens and apostrophes`;
  return '';
}

export function validateEmail(value) {
  const v = value.trim();
  if (!v) return 'Email is required';
  if (v.length > 150) return 'Email must be 150 characters or fewer';
  const parts = v.split('@');
  if (parts.length !== 2) return EMAIL_HINT;
  const [local, domain] = parts;
  const labels = domain.split('.');
  const valid =
    local.length <= 64 &&
    EMAIL_LOCAL_RE.test(local) &&
    labels.length >= 2 &&
    labels.every((l) => DOMAIN_LABEL_RE.test(l)) &&
    /^[A-Za-z]{2,}$/.test(labels[labels.length - 1]);
  return valid ? '' : EMAIL_HINT;
}

export const PASSWORD_RULES = [
  { id: 'length', label: '8–64 characters', message: 'Password must be 8 to 64 characters', test: (p) => p.length >= 8 && p.length <= 64 },
  { id: 'lower', label: 'A lowercase letter', message: 'Password needs a lowercase letter', test: (p) => /[a-z]/.test(p) },
  { id: 'upper', label: 'An uppercase letter', message: 'Password needs an uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { id: 'digit', label: 'A number', message: 'Password needs a number', test: (p) => /\d/.test(p) },
  { id: 'special', label: 'A special character', message: 'Password needs a special character, like ! or #', test: (p) => /[^A-Za-z0-9\s]/.test(p) },
  { id: 'space', label: 'No spaces', message: 'Password cannot contain spaces', test: (p) => !/\s/.test(p) },
];

export const passwordChecks = (value) => PASSWORD_RULES.map((r) => ({ id: r.id, label: r.label, ok: r.test(value) }));

export function validatePassword(value) {
  if (!value) return 'Password is required';
  const failed = PASSWORD_RULES.find((r) => !r.test(value));
  return failed ? failed.message : '';
}

// Login only checks presence: the server decides whether the credentials are right.
export const validateLoginPassword = (value) => (value ? '' : 'Password is required');

export function validateConfirmPassword(password, confirm) {
  if (!confirm) return 'Confirm your password';
  return password === confirm ? '' : 'Passwords do not match';
}

const compact = (errors) => Object.fromEntries(Object.entries(errors).filter(([, msg]) => msg));

export const validateLoginForm = ({ email, password }) =>
  compact({ email: validateEmail(email), password: validateLoginPassword(password) });

export const validateForgotPasswordForm = ({ email }) => compact({ email: validateEmail(email) });

export const validateResetPasswordForm = ({ newPassword, confirmNewPassword }) =>
  compact({
    newPassword: validatePassword(newPassword),
    confirmNewPassword: validateConfirmPassword(newPassword, confirmNewPassword),
  });

export const validateRegisterForm =({ firstName, lastName, email, password, confirmPassword }) =>
  compact({
    firstName: validateName(firstName, 'First name'),
    lastName: validateName(lastName, 'Last name'),
    email: validateEmail(email),
    password: validatePassword(password),
    confirmPassword: validateConfirmPassword(password, confirmPassword),
  });
