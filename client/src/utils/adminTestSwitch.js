// TEMPORARY, for testing only. Lets you flip an "Admin" switch on the login page so the Admin link
// shows in the menu before the server sends a role. Anyone can flip it, so it only shows or hides
// the link: the server still decides who can open the admin data (403 for non-admins). The switch
// is only offered by `npm run dev`; a production build never shows it and ignores any saved value.
// When the server sends the role, delete this file and its two uses (Login.jsx, NavMenu.jsx) and
// keep only `user.role === 'admin'`.

const KEY = 'allergeats.testAdmin';

export const TEST_ADMIN_SWITCH_AVAILABLE = import.meta.env.DEV;

export function getTestAdmin() {
  if (!TEST_ADMIN_SWITCH_AVAILABLE) return false;
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function setTestAdmin(on) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // storage blocked: the switch just won't stick
  }
}

// An admin for the menu link: the server says so (user.role), or the test switch is on.
export const showAdminLink = (user) => user?.role === 'admin' || getTestAdmin();
