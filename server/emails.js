// Text of the emails the app sends. Each returns { subject, text, html } for mailer.sendMail.

const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const firstName = name => String(name).split(' ')[0];

function resetEmail(name, link) {
  return {
    subject: 'Reset your AllerG Eats password',
    text: `Hi ${firstName(name)},\n\nWe received a request to reset your AllerG Eats password. Open this link to choose a new one:\n\n${link}\n\nThe link expires in 30 minutes and can only be used once. If you didn't ask for this, you can ignore this email; your password won't change.`,
    html: `<p>Hi ${escapeHtml(firstName(name))},</p>
<p>We received a request to reset your AllerG Eats password.</p>
<p><a href="${escapeHtml(link)}">Choose a new password</a></p>
<p>The link expires in 30 minutes and can only be used once. If you didn't ask for this, you can ignore this email; your password won't change.</p>`,
  };
}

function verificationEmail(name, link) {
  return {
    subject: 'Verify your AllerG Eats email address',
    text: `Hi ${firstName(name)},\n\nPlease confirm this is your email address by opening this link:\n\n${link}\n\nThe link expires in 24 hours. If you didn't create an AllerG Eats account, you can ignore this email.`,
    html: `<p>Hi ${escapeHtml(firstName(name))},</p>
<p>Please confirm this is your email address.</p>
<p><a href="${escapeHtml(link)}">Verify my email</a></p>
<p>The link expires in 24 hours. If you didn't create an AllerG Eats account, you can ignore this email.</p>`,
  };
}

module.exports = { escapeHtml, resetEmail, verificationEmail };
