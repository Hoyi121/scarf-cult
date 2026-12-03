export const PAL = {
  BONE: '#F2E8D5',
  INK: '#141013',
  CRIMSON: '#D92B3A',
  GOLD: '#D9A74A',
  DUSK: '#3B3142',
} as const;

export type PalKey = keyof typeof PAL;
