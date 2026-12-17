export const VIEW_W = 1280;
export const VIEW_H = 720;
/** Canvas pixels per game unit. Art is always drawn at 2x. */
export const RES = window.devicePixelRatio > 1 || window.screen.width > 1440 ? 2 : 1;

export const TILE = 64;
export const WORLD_W = 118 * TILE;
const BASE_Y = 592;
/** World y of a surface `h` tiles above the lowest ground. */
export const yAt = (h: number) => BASE_Y - h * TILE;

// Everything below is in tiles. The jump reaches 3.3 tiles up and about 4 across, so
// required steps stay at 2 or less and gaps at 3 or less, in both directions.
export interface Surface { from: number; to: number; h: number }

export const GROUND: Surface[] = [
  { from: 0, to: 16, h: 0 },
  { from: 18, to: 30, h: 0 },
  { from: 30, to: 36, h: 1 },
  { from: 39, to: 54, h: 0 },
  { from: 56, to: 62, h: 1 },
  { from: 62, to: 68, h: 2 },
  { from: 74, to: 90, h: 0 },
  { from: 93, to: 100, h: 1 },
  { from: 100, to: 118, h: 0 },
];

/** One-way wooden platforms: jump up through them, land on top. */
export const PLATFORMS: Surface[] = [
  { from: 24, to: 27, h: 2 },
  { from: 42, to: 45, h: 2 },
  { from: 47, to: 50, h: 4 },
  { from: 70, to: 72, h: 2 },
  { from: 78, to: 81, h: 2 },
  { from: 83, to: 86, h: 4 },
  { from: 95, to: 98, h: 3 },
  { from: 104, to: 108, h: 2 },
];

export const BERRIES: { x: number; h: number }[] = [
  { x: 8.5, h: 1.6 },
  { x: 25.5, h: 2.8 },
  { x: 33, h: 3.2 },
  { x: 37.5, h: 4.3 },
  { x: 48.5, h: 4.8 },
  { x: 65, h: 3.9 },
  { x: 71, h: 2.8 },
  { x: 84.5, h: 4.8 },
  { x: 96.5, h: 3.8 },
  { x: 106, h: 2.8 },
];

/** Slimes patrol between `from` and `to`, staying clear of the spots where a fall returns the fox. */
export const SLIMES: (Surface & { speed: number })[] = [
  { from: 11, to: 14.3, h: 0, speed: 60 },
  { from: 20, to: 25, h: 0, speed: 75 },
  { from: 31, to: 34.3, h: 1, speed: 70 },
  { from: 41, to: 46, h: 0, speed: 85 },
  { from: 48, to: 52.3, h: 0, speed: 85 },
  { from: 63, to: 66.3, h: 2, speed: 75 },
  { from: 76, to: 81, h: 0, speed: 95 },
  { from: 83, to: 88, h: 0, speed: 95 },
  { from: 101.5, to: 107, h: 0, speed: 100 },
];

export const START_X = 2.5 * TILE;
export const DOOR_X = 114 * TILE;
