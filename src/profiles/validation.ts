import { DISPLAY_NAME_MAX_LENGTH } from '../accounts/validation.js';
import { isStateCode } from './us-states.js';

export const CITY_MAX_LENGTH = 100;
export const CAT_NAME_MAX_LENGTH = 50;

export interface ProfileInput {
  displayName: string;
  state: string;
  city: string;
}

export interface ProfileValue {
  displayName: string;
  state: string | null;
  city: string | null;
}

export type ProfileErrors = Partial<Record<keyof ProfileInput, string[]>>;

const collapse = (s: string) => s.trim().replace(/\s+/g, ' ');

/** Owner name is required; state and city are optional but go together (N3, D3). */
export function validateProfile(
  input: ProfileInput,
): { ok: true; value: ProfileValue } | { ok: false; errors: ProfileErrors } {
  const displayName = collapse(input.displayName);
  const state = input.state.trim();
  const city = collapse(input.city);
  const errors: ProfileErrors = {};

  if (!displayName) errors.displayName = ['Enter your owner name.'];
  else if (displayName.length > DISPLAY_NAME_MAX_LENGTH) {
    errors.displayName = [`Owner name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`];
  }

  if (state && !isStateCode(state)) errors.state = ['Choose a state from the list.'];
  else if (city && !state) errors.state = ['Choose a state for your city.'];
  if (state && !city && !errors.state) errors.city = ['Enter a city for your state.'];
  if (city.length > CITY_MAX_LENGTH) {
    errors.city = [`City must be ${CITY_MAX_LENGTH} characters or fewer.`];
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { displayName, state: state || null, city: city || null } };
}

export function validateCatName(
  raw: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const name = collapse(raw);
  if (!name) return { ok: false, error: "Enter your cat's name." };
  if (name.length > CAT_NAME_MAX_LENGTH) {
    return { ok: false, error: `Cat name must be ${CAT_NAME_MAX_LENGTH} characters or fewer.` };
  }
  return { ok: true, value: name };
}
