// Level data in world units; y grows downward. Ground top is y=560, view height 640.
// Low platforms (y>=420) never sit above slime patrols or gaps: they would block jump arcs.
export const WORLD = { width: 4800, groundY: 560, viewH: 640 };

export const LEVEL = {
  spawn: { x: 90, y: 500 },
  platforms: [
    { x: 0, y: 560, w: 1400, h: 220 },
    { x: 1520, y: 560, w: 900, h: 220 },
    { x: 2560, y: 560, w: 2240, h: 220 },
    { x: 300, y: 440, w: 160, h: 24 },
    { x: 600, y: 340, w: 160, h: 24 },
    { x: 900, y: 440, w: 160, h: 24 },
    { x: 2000, y: 330, w: 160, h: 24 },
    { x: 2150, y: 440, w: 160, h: 24 },
    { x: 2980, y: 440, w: 160, h: 24 },
    { x: 3080, y: 320, w: 150, h: 24 },
    { x: 3620, y: 440, w: 160, h: 24 },
    { x: 3680, y: 330, w: 150, h: 24 },
    { x: 4300, y: 440, w: 160, h: 24 },
  ],
  berries: [
    { x: 380, y: 396 }, { x: 680, y: 296 }, { x: 980, y: 386 }, { x: 1470, y: 416 },
    { x: 2080, y: 286 }, { x: 2230, y: 396 }, { x: 2510, y: 406 }, { x: 3060, y: 376 },
    { x: 3130, y: 286 }, { x: 4460, y: 516 },
  ],
  slimes: [
    { x1: 1120, x2: 1280 },
    { x1: 1650, x2: 1900 },
    { x1: 2700, x2: 2950 },
    { x1: 3200, x2: 3550 },
    { x1: 3900, x2: 4250 },
  ],
  door: { x: 4620, y: 560 },
};
