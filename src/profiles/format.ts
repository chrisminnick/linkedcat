import { stateName } from './us-states.js';

/** "Santa Fe, New Mexico", or null when no location is set. */
export function formatLocation(city: string | null, state: string | null): string | null {
  const name = stateName(state);
  return city && name ? `${city}, ${name}` : null;
}
