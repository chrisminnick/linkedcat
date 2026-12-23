export interface RegistrationInput {
  email: string;
  password: string;
  displayName: string;
}

export type RegistrationField = keyof RegistrationInput;
export type FieldErrors = Partial<Record<RegistrationField, string[]>>;

export type ValidationResult =
  { ok: true; value: RegistrationInput } | { ok: false; errors: FieldErrors };

export const PASSWORD_MIN_LENGTH = 8;
/** Upper bound keeps hashing cost predictable; not a user-facing rule in practice. */
export const PASSWORD_MAX_LENGTH = 256;
export const DISPLAY_NAME_MAX_LENGTH = 50;
export const EMAIL_MAX_LENGTH = 254;

// Deliberately simple: one @, no spaces, a dot in the domain.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Password rule from decision N4: 8+ characters, a number, an uppercase letter. */
export function passwordErrors(password: string): string[] {
  if (password.length === 0) return ['Enter a password.'];
  const errors: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.push(`Password must be at least ${PASSWORD_MIN_LENGTH} characters.`);
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    errors.push(`Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`);
  }
  if (!/[0-9]/.test(password)) errors.push('Password must include at least one number.');
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must include at least one uppercase letter.');
  }
  return errors;
}

export function validateRegistration(input: RegistrationInput): ValidationResult {
  const email = normalizeEmail(input.email);
  const displayName = input.displayName.trim();
  const errors: FieldErrors = {};

  if (email.length === 0) errors.email = ['Enter your email address.'];
  else if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    errors.email = ['Enter a valid email address.'];
  }

  const pwErrors = passwordErrors(input.password);
  if (pwErrors.length > 0) errors.password = pwErrors;

  if (displayName.length === 0) errors.displayName = ['Enter a display name.'];
  else if (displayName.length > DISPLAY_NAME_MAX_LENGTH) {
    errors.displayName = [`Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`];
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { email, password: input.password, displayName } };
}
