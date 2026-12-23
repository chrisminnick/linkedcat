import { describe, expect, it } from 'vitest';
import { validateRegistration } from '../../src/accounts/validation.js';

const valid = { email: 'Tom@Example.com ', password: 'Whiskers9', displayName: '  Tom  ' };

describe('validateRegistration', () => {
  it('accepts valid input and normalizes email and display name', () => {
    const result = validateRegistration(valid);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({
        email: 'tom@example.com',
        password: 'Whiskers9',
        displayName: 'Tom',
      });
    }
  });

  it.each([
    ['missing email', { ...valid, email: '' }, 'email', 'Enter your email address.'],
    [
      'invalid email',
      { ...valid, email: 'tom.example.com' },
      'email',
      'Enter a valid email address.',
    ],
    ['missing password', { ...valid, password: '' }, 'password', 'Enter a password.'],
    [
      'short password',
      { ...valid, password: 'Whisk9' },
      'password',
      'Password must be at least 8 characters.',
    ],
    [
      'no number',
      { ...valid, password: 'Whiskers' },
      'password',
      'Password must include at least one number.',
    ],
    [
      'no uppercase',
      { ...valid, password: 'whiskers9' },
      'password',
      'Password must include at least one uppercase letter.',
    ],
    [
      'missing display name',
      { ...valid, displayName: '   ' },
      'displayName',
      'Enter a display name.',
    ],
    [
      'long display name',
      { ...valid, displayName: 'x'.repeat(51) },
      'displayName',
      'Display name must be 50 characters or fewer.',
    ],
  ])('rejects %s with an explanation', (_label, input, field, message) => {
    const result = validateRegistration(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[field as keyof typeof result.errors]).toContain(message);
  });

  it('reports every failing rule at once', () => {
    const result = validateRegistration({ email: '', password: 'abc', displayName: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(['displayName', 'email', 'password']);
      expect(result.errors.password).toHaveLength(3);
    }
  });
});
