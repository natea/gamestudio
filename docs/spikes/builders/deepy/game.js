// Game state and logic: physics, pickups, slimes, hearts, door, win/lose.
import { LEVEL, WORLD } from './level.js';

const GRAV = 1900, SPEED = 330, JUMP = 720;

export function newGame() {
  return {
    state: 'play', // play | win | lose
    hearts: 3,
    collected: 0,
    doorOpen: false,
    time: 0,
    fox: {
      x: LEVEL.spawn.x, y: LEVEL.spawn.y, vx: 0, vy: 0, w: 34, h: 42,
      onGround: false, face: 1, invuln: 0, runTime: 0, coyote: 0, jumpBuf: 0,
      safeX: LEVEL.spawn.x, safeY: LEVEL.spawn.y,
    },
    berries: LEVEL.berries.map(b => ({ x: b.x, y: b.y, taken: false })),
    slimes: LEVEL.slimes.map((s, i) => ({
      x: (s.x1 + s.x2) / 2, x1: s.x1, x2: s.x2,
      dir: i % 2 ? -1 : 1, speed: 70 + (i % 3) * 20, squashed: 0,
    })),
  };
}

function moveToward(v, target, step) {
  if (v < target) return Math.min(v + step, target);
  return Math.max(v - step, target);
}

function collide(g, f, isX) {
  for (const p of LEVEL.platforms) {
    const fx1 = f.x - f.w / 2, fx2 = f.x + f.w / 2;
    const fy1 = f.y - f.h / 2, fy2 = f.y + f.h / 2;
    if (fx2 <= p.x || fx1 >= p.x + p.w || fy2 <= p.y || fy1 >= p.y + p.h) continue;
    if (isX) {
      f.x = f.vx > 0 ? p.x - f.w / 2 : p.x + p.w + f.w / 2;
      f.vx = 0;
    } else if (f.vy > 0) {
      f.y = p.y - f.h / 2; f.vy = 0; f.onGround = true;
    } else if (f.vy < 0) {
      f.y = p.y + p.h + f.h / 2; f.vy = 0;
    }
  }
}

function hurt(g, slime) {
  const f = g.fox;
  g.hearts -= 1;
  f.invuln = 1.5;
  if (slime) {
    f.vx = Math.sign(f.x - slime.x || 1) * 380;
    f.vy = -330;
  } else {
    f.x = f.safeX; f.y = f.safeY - 4; f.vx = 0; f.vy = 0;
  }
  if (g.hearts <= 0) g.state = 'lose';
}

export function update(g, input, dt) {
  g.time += dt;
  if (g.state !== 'play') return;
  const f = g.fox;
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir) f.face = dir;
  f.vx = moveToward(f.vx, dir * SPEED, (f.onGround ? 2600 : 1600) * dt);
  f.coyote = f.onGround ? 0.1 : Math.max(0, f.coyote - dt);
  f.jumpBuf = Math.max(0, f.jumpBuf - dt);
  if (f.jumpBuf > 0 && (f.onGround || f.coyote > 0)) {
    f.vy = -JUMP; f.onGround = false; f.coyote = 0; f.jumpBuf = 0;
  }
  if (!input.jumpHeld && f.vy < -260) f.vy = -260; // variable jump height
  f.vy = Math.min(f.vy + GRAV * dt, 1200);
  f.x += f.vx * dt;
  collide(g, f, true);
  f.y += f.vy * dt;
  f.onGround = false;
  collide(g, f, false);
  f.x = Math.max(f.w / 2, Math.min(WORLD.width - f.w / 2, f.x));
  if (f.onGround) { f.safeX = f.x; f.safeY = f.y; }
  if (f.onGround && Math.abs(f.vx) > 20) f.runTime += dt;
  f.invuln = Math.max(0, f.invuln - dt);
  if (f.y > WORLD.viewH + 220) hurt(g, null);
  for (const b of g.berries) {
    if (!b.taken && Math.hypot(b.x - f.x, b.y - f.y) < 34) {
      b.taken = true; g.collected += 1;
      if (g.collected >= 10) g.doorOpen = true;
    }
  }
  for (const s of g.slimes) {
    if (s.squashed > 0) { s.squashed -= dt; continue; }
    s.x += s.dir * s.speed * dt;
    if (s.x < s.x1) { s.x = s.x1; s.dir = 1; }
    if (s.x > s.x2) { s.x = s.x2; s.dir = -1; }
    if (f.invuln > 0) continue;
    const fx1 = f.x - f.w / 2, fx2 = f.x + f.w / 2;
    const fy1 = f.y - f.h / 2, fy2 = f.y + f.h / 2;
    const sx1 = s.x - 22, sx2 = s.x + 22, sy1 = WORLD.groundY - 38, sy2 = WORLD.groundY;
    if (fx2 > sx1 && fx1 < sx2 && fy2 > sy1 && fy1 < sy2) {
      if (f.vy > 0 && fy2 < sy1 + 26) {
        s.squashed = 0.6; f.vy = -430;
      } else {
        hurt(g, s);
      }
    }
  }
  const d = LEVEL.door;
  if (g.doorOpen && Math.abs(f.x - d.x) < 30 && f.y + f.h / 2 > d.y - 90) g.state = 'win';
}

// Test hooks used by app_check (keys T, B, K in main.js).
export function testSlime(g) {
  g.slimes.push({
    x: g.fox.x + 70 * g.fox.face, x1: g.fox.x - 60, x2: g.fox.x + 200,
    dir: 1, speed: 0, squashed: 0,
  });
}
export function testBerries(g) {
  for (const b of g.berries) b.taken = true;
  g.collected = 10; g.doorOpen = true;
}
export function testHurt(g) {
  if (g.state === 'play') hurt(g, null);
}
export function testDoor(g) {
  g.fox.x = LEVEL.door.x - 60; g.fox.y = WORLD.groundY - 30; g.fox.vx = 0; g.fox.vy = 0;
}
