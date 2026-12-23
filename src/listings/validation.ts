import { isStateCode } from '../profiles/us-states.js';
import { CITY_MAX_LENGTH } from '../profiles/validation.js';

export const LISTING_NAME_MAX_LENGTH = 100;
export const LISTING_DESCRIPTION_MAX_LENGTH = 2000;
export const LISTING_URL_MAX_LENGTH = 500;

export interface ListingInput {
  name: string;
  categoryId: string;
  description: string;
  state: string;
  city: string;
  url: string;
}

export interface ListingValue {
  name: string;
  categoryId: number;
  description: string;
  state: string | null;
  city: string | null;
  url: string | null;
}

export type ListingErrors = Partial<Record<keyof ListingInput, string[]>>;

const collapse = (s: string) => s.trim().replace(/\s+/g, ' ');
const URL_ERROR = 'Enter a web address starting with http:// or https://.';

function validUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Decision D5: name, category and description are required; location
 * (state and city together) and an http(s) URL are optional. Whether the
 * category exists is checked by the caller.
 */
export function validateListing(
  input: ListingInput,
): { ok: true; value: ListingValue } | { ok: false; errors: ListingErrors } {
  const errors: ListingErrors = {};
  const name = collapse(input.name);
  const description = input.description.trim();
  const state = input.state.trim();
  const city = collapse(input.city);
  const rawUrl = input.url.trim();

  if (!name) errors.name = ['Enter a name for the listing.'];
  else if (name.length > LISTING_NAME_MAX_LENGTH) {
    errors.name = [`Name must be ${LISTING_NAME_MAX_LENGTH} characters or fewer.`];
  }

  const categoryId = /^\d+$/.test(input.categoryId) ? Number(input.categoryId) : null;
  if (!input.categoryId) errors.categoryId = ['Choose a category.'];
  else if (!categoryId) errors.categoryId = ['Choose a category from the list.'];

  if (!description) errors.description = ['Enter a description.'];
  else if ([...description].length > LISTING_DESCRIPTION_MAX_LENGTH) {
    errors.description = ['Description must be 2,000 characters or fewer.'];
  }

  if (state && !isStateCode(state)) errors.state = ['Choose a state from the list.'];
  else if (city && !state) errors.state = ['Choose a state for the city.'];
  if (state && !city && !errors.state) errors.city = ['Enter a city for the state.'];
  if (city.length > CITY_MAX_LENGTH)
    errors.city = [`City must be ${CITY_MAX_LENGTH} characters or fewer.`];

  let url: string | null = null;
  if (rawUrl) {
    url = rawUrl.length <= LISTING_URL_MAX_LENGTH ? validUrl(rawUrl) : null;
    if (!url) errors.url = [URL_ERROR];
  }

  if (Object.keys(errors).length > 0 || !categoryId) return { ok: false, errors };
  return {
    ok: true,
    value: { name, categoryId, description, state: state || null, city: city || null, url },
  };
}
