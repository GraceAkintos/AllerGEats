import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateName, validateEmail, validatePassword, validateLoginPassword,
  validateConfirmPassword, validateLoginForm, validateRegisterForm, validateForgotForm, passwordChecks,
} from './validators.js';

test('validateName', () => {
  assert.equal(validateName('', 'First name'), 'First name is required');
  assert.equal(validateName('   ', 'First name'), 'First name is required');
  assert.match(validateName('A', 'Last name'), /at least 2/);
  assert.match(validateName('x'.repeat(41), 'Last name'), /40 characters/);
  assert.match(validateName('Noman123', 'First name'), /only contain letters/);
  assert.match(validateName('<b>', 'First name'), /only contain letters/);
  for (const ok of ['Noman', ' Noman ', "O'Brien", 'Mary-Jane', 'Anne Marie', 'José', 'Ayşe']) {
    assert.equal(validateName(ok, 'First name'), '', ok);
  }
});

test('validateEmail rejects bad addresses', () => {
  const bad = ['', '   ', 'plain', 'a@', '@b.com', 'a@b', 'a@b.c', 'a b@c.com', 'a@@b.com',
    'a..b@c.com', '.a@c.com', 'a.@c.com', 'a@-b.com', 'a@b-.com', 'a@b..com', 'a@b.c0m', 'a@b.com.'];
  for (const e of bad) assert.notEqual(validateEmail(e), '', `should reject "${e}"`);
  assert.match(validateEmail('a'.repeat(250) + '@b.com'), /254/);
});

test('validateEmail accepts good addresses', () => {
  for (const e of ['a@b.co', ' user@example.com ', 'first.last@sub.domain.org', 'user+tag@example.io', "o'brien@example.com"]) {
    assert.equal(validateEmail(e), '', e);
  }
});

test('validatePassword enforces every rule', () => {
  assert.equal(validatePassword(''), 'Password is required');
  assert.match(validatePassword('Ab1!'), /8 to 64/);
  assert.match(validatePassword('A'.repeat(65) + 'a1!'), /8 to 64/);
  assert.match(validatePassword('ABCDEFG1!'), /lowercase/);
  assert.match(validatePassword('abcdefg1!'), /uppercase/);
  assert.match(validatePassword('Abcdefgh!'), /number/);
  assert.match(validatePassword('Abcdefg12'), /special/);
  assert.match(validatePassword('Abcd 123!x'), /spaces/);
  assert.equal(validatePassword('Str0ng!Pass'), '');
});

test('passwordChecks reports each rule', () => {
  const checks = passwordChecks('abc');
  assert.equal(checks.find((c) => c.id === 'lower').ok, true);
  assert.equal(checks.find((c) => c.id === 'upper').ok, false);
  assert.equal(checks.find((c) => c.id === 'length').ok, false);
  assert.ok(passwordChecks('Str0ng!Pass').every((c) => c.ok));
});

test('login password and confirm password', () => {
  assert.equal(validateLoginPassword(''), 'Password is required');
  assert.equal(validateLoginPassword('x'), '');
  assert.equal(validateConfirmPassword('a', ''), 'Confirm your password');
  assert.equal(validateConfirmPassword('a', 'b'), 'Passwords do not match');
  assert.equal(validateConfirmPassword('a', 'a'), '');
});

test('form-level validators only return failing fields', () => {
  assert.deepEqual(Object.keys(validateLoginForm({ email: '', password: '' })), ['email', 'password']);
  assert.deepEqual(validateLoginForm({ email: 'a@b.co', password: 'x' }), {});
  assert.deepEqual(Object.keys(validateForgotForm({ email: 'nope' })), ['email']);
  assert.deepEqual(Object.keys(validateRegisterForm({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '' })).sort(),
    ['confirmPassword', 'email', 'firstName', 'lastName', 'password']);
  assert.deepEqual(validateRegisterForm({ firstName: 'Noman', lastName: 'Khan', email: 'n@k.com', password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' }), {});
});
