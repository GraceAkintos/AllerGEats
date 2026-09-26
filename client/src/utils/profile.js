import { validateConfirmPassword, validateEmail, validateName, validatePassword } from './validators.js';

export const EMPTY_PROFILE = { firstName: '', lastName: '', email: '' };
export const EMPTY_PASSWORD_CHANGE = { newPassword: '', confirmNewPassword: '' };

const compact = (errors) => Object.fromEntries(Object.entries(errors).filter(([, msg]) => msg));

export const validateProfileForm = ({ firstName, lastName, email }) =>
  compact({
    firstName: validateName(firstName, 'First name'),
    lastName: validateName(lastName, 'Last name'),
    email: validateEmail(email),
  });

export const validatePasswordChangeForm = ({ newPassword, confirmNewPassword }) =>
  compact({
    newPassword: validatePassword(newPassword),
    confirmNewPassword: validateConfirmPassword(newPassword, confirmNewPassword),
  });
