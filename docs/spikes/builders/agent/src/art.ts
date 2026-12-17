// All art is drawn here with one set of rules: flat rounded shapes, one shade tone, and the
// same dark outline on everything the player can touch. Scenery behind it has no outline.
import type Phaser from 'phaser';
import { GROUND, PLATFORMS, TILE, VIEW_H, VIEW_W, yAt } from './level';

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
export const INK = '#2a1b3d';
const LINE = 4;
const ART = 2; // texture pixels per game unit
export const FONT = 'ui-rounded, "Arial Rounded MT Bold", "Nunito", "Trebuchet MS", sans-serif';

const C = {
  fur: '#f58a3c', furDark: '#d9692b', cream: '#fff1dc', scarf: '#e8323f', scarfDark: '#b81f3a',
  slime: '#9be03f', slimeDark: '#6dbb33', slimeLight: '#d6f78e',
  berry: '#59e0f5', berryDark: '#2ba6dd', leaf: '#3fbf7f',
  grass: '#45b58c', grassDark: '#2f8f7a', grassLight: '#7fd9a5',
  soil: '#7a5470', soilDark: '#63425f', stone: '#97708a',
  wood: '#b9784f', woodDark: '#935a44', woodLight: '#d99a68', gold: '#ffd35c',
};

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Fill a path and give it the shared outline. The shade is clipped inside the shape. */
function shape(c: Ctx, fill: string, path: () => void, shade?: () => void) {
  c.beginPath();
  path();
  c.fillStyle = fill;
  c.fill();
  if (shade) {
    c.save();
    c.clip();
    shade();
    c.restore();
    c.beginPath();
    path();
  }
  c.strokeStyle = INK;
  c.lineWidth = LINE;
  c.stroke();
}
function dot(c: Ctx, color: string, x: number, y: number, rx: number, ry = rx, rot = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, 7);
  c.fillStyle = color;
  c.fill();
}
function line(c: Ctx, width: number, ...pts: Pt[]) {
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
  c.lineWidth = width;
  c.stroke();
}
/** A limb: a thick round line with an outline around it. */
function limb(c: Ctx, color: string, width: number, a: Pt, b: Pt, bend?: Pt) {
  for (const [style, w] of [[INK, width + LINE * 1.6], [color, width]] as const) {
    c.beginPath();
    c.moveTo(...a);
    if (bend) c.quadraticCurveTo(...bend, ...b);
    else c.lineTo(...b);
    c.strokeStyle = style;
    c.lineWidth = w;
    c.stroke();
  }
}

// ---------------------------------------------------------------- fox

interface Pose {
  /** Foot offsets [x, lift] for the far and near foot. */
  feet: Pt[];
  arms: Pt[];
  bob?: number;
  lean?: number;
  tail?: number;
  ears?: number;
  eye?: 'shut' | 'hurt' | 'happy';
  mouth?: boolean;
}

function drawFox(c: Ctx, p: Pose) {
  const bob = p.bob ?? 0;
  const hip = -20 - bob;
  c.save();
  c.rotate(p.lean ?? 0);

  // tail
  c.save();
  c.translate(-9, hip - 2);
  c.rotate(p.tail ?? 0);
  shape(c, C.fur, () => {
    c.moveTo(2, 5);
    c.bezierCurveTo(-16, 14, -38, 6, -47, -20);
    c.bezierCurveTo(-34, -13, -22, -19, -13, -13);
    c.bezierCurveTo(-6, -8, 0, -6, 4, -6);
    c.closePath();
  }, () => {
    dot(c, C.furDark, -14, 11, 26, 8, 0.2);
    dot(c, C.cream, -46, -16, 15, 17, -0.5);
  });
  c.restore();

  const leg = (x: number, f: Pt, color: string) => {
    limb(c, color, 9, [x, hip + 2], [x + f[0], -6 - f[1]], [x + f[0] * 0.35 + 3, hip + 10 - f[1] * 0.3]);
    shape(c, INK, () => c.ellipse(x + f[0] + 3, -4 - f[1], 6, 3, f[0] < -8 ? 0.6 : 0, 0, 7));
  };
  const arm = (x: number, a: Pt, color: string) =>
    limb(c, color, 7, [x, hip - 14], [x + a[0], hip - 10 + a[1]], [x + a[0] * 0.4, hip - 8 + a[1] * 0.3]);

  arm(5, p.arms[0], C.furDark);
  leg(5, p.feet[0], C.furDark);
  shape(c, C.fur, () => c.ellipse(0, hip - 8, 14, 17, 0, 0, 7), () => {
    dot(c, C.furDark, -9, hip - 1, 9, 16);
    dot(c, C.cream, 9, hip - 5, 9, 14);
  });
  leg(-5, p.feet[1], C.fur);

  // head
  c.save();
  c.translate(0, -bob * 1.3);
  const drawEar = (x: number, fill: string) => {
    c.save();
    c.translate(x, -66);
    c.rotate(p.ears ?? 0);
    shape(c, fill, () => {
      c.moveTo(-11, 4);
      c.quadraticCurveTo(-11, -16, -3, -27);
      c.quadraticCurveTo(8, -16, 11, 2);
      c.closePath();
    }, () => dot(c, INK, -3, -27, 8, 11));
    c.restore();
  };
  drawEar(13, C.furDark);
  drawEar(-9, C.fur);
  shape(c, C.fur, () => {
    c.moveTo(-22, -52);
    c.bezierCurveTo(-24, -80, 22, -82, 26, -58);
    c.quadraticCurveTo(30, -52, 40, -49);
    c.quadraticCurveTo(42, -42, 32, -39);
    c.quadraticCurveTo(12, -31, -8, -35);
    c.quadraticCurveTo(-21, -38, -22, -52);
    c.closePath();
  }, () => {
    dot(c, C.furDark, -22, -48, 8, 18);
    dot(c, C.cream, 24, -38, 25, 11, -0.16);
  });
  dot(c, INK, 38, -48, 5, 4.2);
  c.strokeStyle = INK;
  if (p.eye === 'hurt') line(c, 3, [9, -62], [17, -57], [9, -52]);
  else if (p.eye) {
    c.beginPath();
    if (p.eye === 'happy') c.arc(13, -54, 5.5, Math.PI * 1.1, Math.PI * 1.9);
    else c.arc(13, -59, 5.5, Math.PI * 0.1, Math.PI * 0.9);
    c.lineWidth = 3;
    c.stroke();
  } else {
    dot(c, INK, 14, -56, 4.4, 6.6);
    dot(c, '#fff', 15.6, -58.6, 1.8, 2.2);
    line(c, 3, [8, -67], [18, -65]); // determined brow
  }
  dot(c, '#f9a08a', 5, -46, 4.5, 2.8);
  if (p.mouth) shape(c, '#b3304a', () => c.ellipse(24, -38.5, 4.5, 3.4, -0.2, 0, 7));
  c.restore();

  // scarf collar; its loose end is simulated live in fox.ts
  c.save();
  c.translate(0, -bob);
  shape(c, C.scarf, () => c.roundRect(-16, -40, 32, 12, 6), () => dot(c, C.scarfDark, 0, -27, 20, 5));
  c.restore();
  arm(-6, p.arms[1], C.fur);
  c.restore();
}

const FOX: Record<string, Pose> = {
  idle: { feet: [[0, 0], [0, 0]], arms: [[8, 8], [-4, 10]] },
  blink: { feet: [[0, 0], [0, 0]], arms: [[8, 8], [-4, 10]], eye: 'shut' },
  jump: { feet: [[7, 8], [-9, 1]], arms: [[17, -12], [-13, -4]], lean: 0.1, tail: -0.45, ears: -0.25, mouth: true },
  fall: { feet: [[8, 3], [-3, 6]], arms: [[17, -14], [-15, -14]], lean: 0.03, tail: 0.5, ears: 0.15 },
  hurt: { feet: [[11, 5], [5, 9]], arms: [[18, -10], [-12, -14]], lean: -0.28, tail: 0.3, ears: -0.5, eye: 'hurt', mouth: true },
  cheer: { feet: [[0, 0], [0, 0]], arms: [[15, -20], [-15, -20]], eye: 'happy', mouth: true },
};
export const RUN_FRAMES = 8;
for (let i = 0; i < RUN_FRAMES; i++) {
  const a = (i / RUN_FRAMES) * Math.PI * 2;
  const foot = (t: number): Pt => [Math.cos(t) * 14, Math.max(0, -Math.sin(t)) * 11];
  FOX['run' + i] = {
    feet: [foot(a + Math.PI), foot(a)],
    arms: [[4 + Math.cos(a) * 13, 4], [Math.cos(a + Math.PI) * 13, 4]],
    bob: Math.abs(Math.sin(a)) * 3.5,
    lean: 0.13,
    tail: 0.15 + Math.sin(a * 2) * 0.1,
    ears: -0.2,
  };
}

// ---------------------------------------------------------------- props

function drawSlime(c: Ctx, flat: boolean) {
  c.save();
  if (flat) c.scale(1.25, 0.42);
  shape(c, C.slime, () => {
    c.moveTo(-29, -3);
    c.bezierCurveTo(-36, -52, 36, -52, 29, -3);
    c.quadraticCurveTo(0, 2, -29, -3);
    c.closePath();
  }, () => {
    dot(c, C.slimeDark, 0, 0, 36, 11);
    dot(c, C.slimeLight, -13, -32, 8, 4.5, -0.5);
  });
  c.restore();
  c.strokeStyle = INK;
  if (flat) {
    for (const x of [4, 18]) {
      line(c, 3, [x - 4, -13], [x + 4, -7]);
      line(c, 3, [x + 4, -13], [x - 4, -7]);
    }
    return;
  }
  for (const x of [4, 19]) {
    dot(c, '#fff', x, -22, 6, 7.5);
    dot(c, INK, x + 1.8, -21, 3.2, 4.6);
  }
  line(c, 3, [-3, -33], [8, -29]); // grumpy brows and mouth
  line(c, 3, [26, -33], [16, -29]);
  line(c, 3, [6, -8], [11, -11], [17, -8]);
}

function drawBerry(c: Ctx) {
  shape(c, C.berryDark, () => c.arc(0, 3, 14, 0, 7), () => {
    dot(c, C.berry, -2, 0, 14);
    dot(c, '#e9fdff', -5, -2, 4, 3, -0.6);
  });
  for (const s of [-1, 1]) {
    shape(c, C.leaf, () => {
      c.moveTo(0, -10);
      c.quadraticCurveTo(s * 5, -20, s * 14, -15);
      c.quadraticCurveTo(s * 10, -7, 0, -10);
      c.closePath();
    });
  }
}

function drawHeart(c: Ctx, full: boolean) {
  const path = () => {
    c.moveTo(0, 15);
    c.bezierCurveTo(-30, -5, -14, -24, 0, -9);
    c.bezierCurveTo(14, -24, 30, -5, 0, 15);
    c.closePath();
  };
  if (!full) return shape(c, '#6d5f8c', path);
  shape(c, C.scarf, path, () => {
    dot(c, C.scarfDark, 8, 12, 18, 8, -0.7);
    dot(c, '#ffb0b0', -8, -7, 4, 2.8, -0.6);
  });
}

/** A hollow tree with a round door. */
function drawDoor(c: Ctx, open: boolean) {
  shape(c, C.wood, () => {
    c.moveTo(-118, 0);
    c.quadraticCurveTo(-82, -12, -80, -60);
    c.quadraticCurveTo(-80, -180, -98, -215);
    c.lineTo(98, -215);
    c.quadraticCurveTo(80, -180, 80, -60);
    c.quadraticCurveTo(82, -12, 118, 0);
    c.closePath();
  }, () => {
    c.fillStyle = C.woodDark;
    c.fillRect(62, -230, 100, 230);
    c.strokeStyle = C.woodDark;
    for (const [x, y, h] of [[-64, -150, 60], [-68, -40, 22], [-40, -170, 24], [20, -166, 20]]) line(c, 5, [x, y], [x + 2, y + h]);
  });
  const puffs = [[-100, -222, 42], [100, -222, 42], [-58, -262, 50], [58, -262, 50], [0, -280, 52], [0, -228, 52]];
  for (const [x, y, r] of puffs) dot(c, INK, x, y, r + LINE);
  for (const [x, y, r] of puffs) dot(c, C.grassDark, x, y, r);
  for (const [x, y, r] of puffs) dot(c, C.grass, x - 4, y - 8, r * 0.82);

  const arch = (r: number) => () => {
    c.moveTo(-r, 0);
    c.lineTo(-r, -62);
    c.arc(0, -62, r, Math.PI, 0);
    c.lineTo(r, 0);
    c.closePath();
  };
  shape(c, C.woodLight, arch(54));
  if (open) {
    shape(c, '#fff3b8', arch(42), () => {
      dot(c, C.gold, 0, -2, 46, 26);
      dot(c, '#ffffff', 0, -58, 22, 30);
    });
    shape(c, C.woodDark, () => { // the door leaf, swung outwards
      c.moveTo(-42, 0);
      c.lineTo(-66, 4);
      c.lineTo(-66, -82);
      c.quadraticCurveTo(-58, -100, -42, -80);
      c.closePath();
    });
  } else {
    shape(c, C.woodDark, arch(42), () => {
      c.strokeStyle = INK;
      for (const x of [-21, 0, 21]) line(c, 2.5, [x, 0], [x, -110]);
    });
    shape(c, C.berryDark, () => c.arc(0, -58, 15, 0, 7), () => dot(c, C.berry, -2, -61, 14));
    dot(c, INK, 0, -61, 4);
    c.strokeStyle = INK;
    line(c, 4, [0, -60], [0, -52]);
  }
}

function drawSign(c: Ctx) {
  limb(c, C.woodDark, 12, [0, -4], [0, -60]);
  shape(c, C.wood, () => c.roundRect(-124, -150, 248, 96, 12), () => {
    c.fillStyle = C.woodDark;
    c.fillRect(-130, -62, 260, 20);
  });
  c.textBaseline = 'middle';
  const key = (x: number, y: number, w: number, label: string) => {
    shape(c, C.cream, () => c.roundRect(x - w / 2, y - 14, w, 28, 7));
    c.fillStyle = INK;
    c.font = 'bold 16px ' + FONT;
    c.textAlign = 'center';
    c.fillText(label, x, y + 1);
  };
  const word = (x: number, y: number, t: string) => {
    c.fillStyle = C.cream;
    c.font = 'bold 20px ' + FONT;
    c.textAlign = 'left';
    c.fillText(t, x, y + 1);
  };
  key(-100, -126, 28, '←');
  key(-66, -126, 28, '→');
  key(-20, -126, 28, 'A');
  key(14, -126, 28, 'D');
  word(48, -126, 'Run');
  key(-83, -86, 62, 'Space');
  key(-20, -86, 28, '↑');
  word(48, -86, 'Jump');
}

// ---------------------------------------------------------------- terrain

function drawGround(c: Ctx, w: number, h: number, seed: number) {
  const r = rng(seed);
  const top = 12; // grass tufts stick up above the walking surface
  shape(c, C.soil, () => c.roundRect(2, top, w - 4, h + 40, 16), () => {
    c.fillStyle = C.soilDark;
    c.fillRect(0, top + 100, w, h);
    for (let x = 24; x < w; x += 50 + r() * 60) {
      c.beginPath();
      c.roundRect(x, top + 46 + r() * Math.max(20, h - 90), 22 + r() * 20, 13 + r() * 6, 7);
      c.fillStyle = C.stone;
      c.fill();
    }
  });
  for (let x = 30; x < w - 30; x += 60 + r() * 130) {
    for (const [color, width] of [[INK, 11], [C.grassLight, 4]] as const) {
      c.strokeStyle = color;
      for (const d of [-6, 0, 6]) line(c, width, [x + d, top + 4], [x + d * 1.6, top - 5 + Math.abs(d) * 0.6]);
    }
  }
  // grass cap with a scalloped lower edge
  shape(c, C.grass, () => {
    c.moveTo(2, top + 24);
    c.quadraticCurveTo(2, top, 18, top);
    c.lineTo(w - 18, top);
    c.quadraticCurveTo(w - 2, top, w - 2, top + 24);
    const n = Math.round(w / 32);
    const step = (w - 4) / n;
    for (let i = n; i > 0; i--) {
      const x = 2 + i * step;
      c.quadraticCurveTo(x - step / 2, top + (i % 2 ? 42 : 34), x - step, top + 24);
    }
    c.closePath();
  }, () => {
    c.fillStyle = C.grassDark;
    c.fillRect(0, top + 21, w, 30);
    c.fillStyle = C.grassLight;
    c.fillRect(0, top, w, 6);
  });
}

function drawPlatform(c: Ctx, w: number) {
  shape(c, C.wood, () => c.roundRect(2, 8, w - 4, 26, 12), () => {
    c.fillStyle = C.woodDark;
    c.fillRect(0, 26, w, 12);
  });
  shape(c, C.grass, () => {
    c.moveTo(4, 18);
    c.quadraticCurveTo(2, 8, 16, 8);
    c.lineTo(w - 16, 8);
    c.quadraticCurveTo(w - 2, 8, w - 4, 18);
    const n = Math.round(w / 26);
    const step = (w - 8) / n;
    for (let i = n; i > 0; i--) c.quadraticCurveTo(4 + (i - 0.5) * step, 30, 4 + (i - 1) * step, 18);
    c.closePath();
  }, () => {
    c.fillStyle = C.grassLight;
    c.fillRect(0, 8, w, 5);
  });
}

// ---------------------------------------------------------------- scenery

function drawSky(c: Ctx) {
  const g = c.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#3a3a7c');
  g.addColorStop(0.45, '#7d68a8');
  g.addColorStop(0.8, '#f0a08f');
  g.addColorStop(1, '#f8c79a');
  c.fillStyle = g;
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  const r = rng(5);
  for (let i = 0; i < 60; i++) dot(c, 'rgba(255,245,220,0.6)', r() * VIEW_W, r() * 260, 0.8 + r() * 1.4);
  dot(c, 'rgba(255,240,205,0.12)', 930, 190, 120);
  dot(c, 'rgba(255,240,205,0.18)', 930, 190, 88);
  dot(c, '#ffeecb', 930, 190, 60);
  dot(c, '#f6d9ae', 950, 176, 11);
  dot(c, '#f6d9ae', 912, 208, 8);
}

/** A row of trees that tiles seamlessly every VIEW_W units. */
function drawForest(c: Ctx, seed: number, color: string, light: string, count: number, size: number, floor: number) {
  const r = rng(seed);
  c.fillStyle = color;
  c.fillRect(0, floor, VIEW_W, VIEW_H - floor);
  for (let i = 0; i < count; i++) {
    const x = ((i + r() * 0.6) / count) * VIEW_W;
    const s = size * (0.75 + r() * 0.5);
    const pine = r() < 0.5;
    const rise = r() * 14;
    for (const ox of [-VIEW_W, 0, VIEW_W]) {
      c.save();
      c.translate(x + ox, floor + 12 - rise);
      c.scale(s, s);
      c.fillStyle = color;
      c.fillRect(-9, -90, 18, 140);
      if (pine) {
        for (let k = 0; k < 3; k++) {
          const y = -50 - k * 52;
          const w = 66 - k * 14;
          c.beginPath();
          c.moveTo(-w, y);
          c.quadraticCurveTo(-w * 0.35, y - 34, 0, y - 94);
          c.quadraticCurveTo(w * 0.35, y - 34, w, y);
          c.quadraticCurveTo(0, y + 16, -w, y);
          c.fill();
        }
      } else {
        for (const [px, py, pr] of [[-38, -110, 40], [38, -112, 42], [0, -150, 50], [0, -105, 44]]) dot(c, color, px, py, pr);
        dot(c, light, -14, -164, 24, 18, -0.5);
        dot(c, light, -48, -122, 14, 10, -0.5);
      }
      c.restore();
    }
  }
}

function drawBush(c: Ctx) {
  c.fillStyle = '#3c7f86';
  c.fillRect(-56, -14, 110, 16);
  for (const [x, y, r] of [[-34, -14, 24], [34, -14, 22], [0, -26, 32]]) dot(c, '#3c7f86', x, y, r);
  for (const [x, y, r] of [[-38, -22, 13], [-6, -38, 16], [30, -22, 11]]) dot(c, '#4a959a', x, y, r);
}
function drawMushroom(c: Ctx) {
  c.beginPath();
  c.roundRect(-6, -22, 12, 24, 5);
  c.fillStyle = '#e8d3d8';
  c.fill();
  c.beginPath();
  c.ellipse(0, -18, 21, 19, 0, Math.PI, 0);
  c.closePath();
  c.fillStyle = '#b96a9b';
  c.fill();
  for (const [x, y, r] of [[-9, -26, 3.5], [4, -30, 4], [13, -23, 2.5]]) dot(c, '#f0cfe0', x, y, r);
}

// ---------------------------------------------------------------- baking

/** Draw every texture once. (ox, oy) is the local zero point, in game units. */
export function bakeArt(scene: Phaser.Scene) {
  if (scene.textures.exists('sky')) return;
  const bake = (key: string, w: number, h: number, ox: number, oy: number, draw: (c: Ctx) => void) => {
    const tex = scene.textures.createCanvas(key, Math.ceil(w * ART), Math.ceil(h * ART))!;
    const c = tex.context;
    c.scale(ART, ART);
    c.translate(ox, oy);
    c.lineJoin = c.lineCap = 'round';
    draw(c);
    tex.refresh();
  };

  for (const [name, pose] of Object.entries(FOX)) bake('fox-' + name, 160, 128, 80, 116, (c) => drawFox(c, pose));
  bake('slime', 80, 56, 40, 50, (c) => drawSlime(c, false));
  bake('slime-flat', 96, 40, 48, 34, (c) => drawSlime(c, true));
  bake('berry', 44, 48, 22, 26, drawBerry);
  bake('heart', 48, 44, 24, 24, (c) => drawHeart(c, true));
  bake('heart-empty', 48, 44, 24, 24, (c) => drawHeart(c, false));
  bake('door', 300, 350, 150, 344, (c) => drawDoor(c, false));
  bake('door-open', 300, 350, 150, 344, (c) => drawDoor(c, true));
  bake('sign', 264, 160, 132, 156, drawSign);
  bake('bush', 130, 70, 65, 66, drawBush);
  bake('mushroom', 50, 44, 25, 42, drawMushroom);

  bake('glow', 128, 128, 64, 64, (c) => {
    const g = c.createRadialGradient(0, 0, 4, 0, 0, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(-64, -64, 128, 128);
  });
  bake('pit', 8, 200, 0, 0, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 150);
    g.addColorStop(0, 'rgba(29,24,56,0)');
    g.addColorStop(1, 'rgba(29,24,56,1)');
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 200);
  });
  bake('puff', 24, 24, 12, 12, (c) => dot(c, '#fff', 0, 0, 10));
  bake('star', 28, 28, 14, 14, (c) => {
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 ? 4 : 12;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = '#fff';
    c.fill();
  });

  bake('panel', 560, 340, 280, 170, (c) => {
    shape(c, C.woodDark, () => c.roundRect(-274, -164, 548, 328, 34));
    shape(c, C.cream, () => c.roundRect(-256, -146, 512, 292, 24));
  });
  bake('button', 260, 76, 130, 38, (c) => {
    shape(c, C.scarf, () => c.roundRect(-126, -34, 252, 68, 24), () => {
      c.fillStyle = C.scarfDark;
      c.fillRect(-130, 22, 260, 20);
    });
  });
  bake('pill', 170, 56, 85, 28, (c) => shape(c, '#3d3166', () => c.roundRect(-82, -25, 164, 50, 25)));
  bake('bubble', 270, 64, 135, 32, (c) => shape(c, C.cream, () => c.roundRect(-131, -26, 262, 52, 22)));

  bake('sky', VIEW_W, VIEW_H, 0, 0, drawSky);
  bake('forest-far', VIEW_W, VIEW_H, 0, 0, (c) => drawForest(c, 11, '#9a78a8', '#a685b0', 13, 1.25, 500));
  bake('forest-mid', VIEW_W, VIEW_H, 0, 0, (c) => drawForest(c, 29, '#6b629b', '#776da6', 9, 1.75, 560));
  bake('forest-near', VIEW_W, VIEW_H, 0, 0, (c) => drawForest(c, 47, '#4a4f86', '#555b93', 6, 2.3, 640));

  GROUND.forEach((s, i) => {
    const w = (s.to - s.from) * TILE;
    const h = VIEW_H - yAt(s.h);
    bake('ground' + i, w, h + 12, 0, 0, (c) => drawGround(c, w, h, 100 + i * 37));
  });
  for (const n of new Set(PLATFORMS.map((p) => p.to - p.from))) {
    bake('platform' + n, n * TILE, 40, 0, 0, (c) => drawPlatform(c, n * TILE));
  }
}
