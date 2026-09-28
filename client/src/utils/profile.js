import { validateConfirmPassword, validateEmail, validateName, validatePassword } from '../../../shared/auth-validation.mjs';

export const EMPTY_PROFILE = { firstName: '', lastName: '', email: '' };
export const EMPTY_PASSWORD_CHANGE = { currentPassword: '', newPassword: '', confirmNewPassword: '' };

const compact = (errors) => Object.fromEntries(Object.entries(errors).filter(([, msg]) => msg));

export const validateProfileForm = ({ firstName, lastName, email, currentPassword }) =>
  compact({
    firstName: validateName(firstName, 'First name'),
    lastName: validateName(lastName, 'Last name'),
    email: validateEmail(email),
    currentPassword: currentPassword ? '' : 'Enter your current password',
  });

export const validatePasswordChangeForm = ({ currentPassword, newPassword, confirmNewPassword }) =>
  compact({
    currentPassword: currentPassword ? '' : 'Enter your current password',
    newPassword: validatePassword(newPassword),
    confirmNewPassword: validateConfirmPassword(newPassword, confirmNewPassword),
  });
