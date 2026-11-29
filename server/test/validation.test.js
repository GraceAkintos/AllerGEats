// Shared form validation, used by both the React forms and the server.
const test = require('node:test');
const assert = require('node:assert/strict');
const { escapeHtml, resetEmail, verificationEmail } = require('../emails');

let v;
test.before(async () => { v = await import('../../shared/auth-validation.mjs'); });

test('email addresses', () => {
  for (const ok of ['name@example.com', 'first.last+tag@sub.example.org']) assert.equal(v.validateEmail(ok), '', ok);
  for (const bad of ['', 'plain', 'a@b', 'a@@b.com', 'a@b.c', `${'x'.repeat(65)}@example.com`]) assert.notEqual(v.validateEmail(bad), '', bad);
});

test('password rules', () => {
  assert.equal(v.validatePassword('Good#Pass1'), '');
  assert.match(v.validatePassword('Sh#1a'), /8 to 64/);
  assert.match(v.validatePassword('nouppercase#1'), /uppercase/);
  assert.match(v.validatePassword('NOLOWER#1'), /lowercase/);
  assert.match(v.validatePassword('NoNumber#'), /number/);
  assert.match(v.validatePassword('NoSpecial1'), /special/);
  assert.match(v.validatePassword('Has Space#1'), /spaces/);
});

test('names', () => {
  assert.equal(v.validateName("O'Brien-Smith", 'Last name'), '');
  assert.equal(v.validateName('José', 'First name'), '');
  assert.match(v.validateName('A', 'First name'), /at least 2/);
  assert.match(v.validateName('R2D2', 'First name'), /only contain letters/);
});

test('reset password form', () => {
  assert.deepEqual(v.validateResetPasswordForm({ newPassword: 'Good#Pass1', confirmNewPassword: 'Good#Pass1' }), {});
  assert.deepEqual(Object.keys(v.validateResetPasswordForm({ newPassword: 'Good#Pass1', confirmNewPassword: 'Other#Pass1' })), ['confirmNewPassword']);
  assert.deepEqual(Object.keys(v.validateForgotPasswordForm({ email: 'nope' })), ['email']);
});

test('emails escape names and include the link', () => {
  assert.equal(escapeHtml('<b>"Tom" & \'Jerry\'</b>'), '&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;');
  const reset = resetEmail('<script> Smith', 'http://localhost:3000/reset-password?token=abc');
  assert.ok(!reset.html.includes('<script>'));
  assert.ok(reset.text.includes('http://localhost:3000/reset-password?token=abc'));
  const verify = verificationEmail('Ada Lovelace', 'http://localhost:3000/verify-email?token=abc');
  assert.match(verify.text, /^Hi Ada,/);
  assert.match(verify.html, /href="http:\/\/localhost:3000\/verify-email\?token=abc"/);
});
