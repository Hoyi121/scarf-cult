import { fnv1a32String } from '../sim/rng/fnv1a';

export function dailySeed(date = new Date()): number {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return fnv1a32String(`${year}${month}${day}`);
}

export function randomSeed(): number {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0] >>> 0;
}
