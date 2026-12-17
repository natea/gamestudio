// Plays the game in Chrome with real key presses. Run: bun run test
// Reads game state from the dev server build; finishes with a check of dist/ over file://.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const T = 64;
const only = process.argv[2];
let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
};

const server = await createServer({ server: { port: 5199, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function open(url, viewport = { width: 1280, height: 720 }, deviceScaleFactor = 1) {
  const page = await browser.newPage({ viewport, deviceScaleFactor });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text()));
  await page.goto(url);
  const shot = (name) => page.screenshot({ path: `${OUT}${name}.png` });
  const status = () => page.textContent('#status');
  await page.waitForFunction(() => document.getElementById('status').textContent);
  await page.waitForTimeout(500);
  return { page, errors, shot, status };
}

/** A player that sees the state and holds real keys. */
function player(page) {
  const held = new Set();
  const key = async (k, on) => {
    if (on === held.has(k)) return;
    on ? held.add(k) : held.delete(k);
    await (on ? page.keyboard.down(k) : page.keyboard.up(k));
  };
  const steer = async (dx, tol = 12) => {
    await key('ArrowRight', dx > tol);
    await key('ArrowLeft', dx < -tol);
  };
  const release = async () => { for (const k of [...held]) await key(k, false); };
  const see = () => page.evaluate(() => {
    const s = window.game.scene.getScene('play');
    const f = s.fox;
    return {
      x: f.x, feet: f.feet, vx: f.body.velocity.x, vy: f.body.velocity.y, grounded: f.grounded, mode: f.mode, hearts: s.hearts, n: s.collected, state: s.state,
      slimes: s.slimes.filter((e) => e.alive).map((e) => ({ x: e.x, y: e.y })),
    };
  });
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms;
    for (;;) {
      const s = await see();
      if (s.state !== 'play' || (await fn(s))) return s;
      if (Date.now() > end) throw new Error('stuck: ' + JSON.stringify(s));
    }
  };
  /** Jump and steer to x until landing. */
  const hop = async (x) => {
    const aim = typeof x === 'function' ? x : () => x;
    await key('Space', true);
    await until(async (s) => { await steer(aim(s) - s.x); return !s.grounded; }, 1000);
    const s = await until(async (st) => { await steer(aim(st) - st.x); return st.grounded; });
    await key('Space', false);
    return s;
  };
  /** Run to x: squash slimes on the way, jump gaps and steps. */
  const runTo = async (x, edges) => {
    await until(async (s) => {
      const dir = Math.sign(x - s.x);
      if (Math.abs(x - s.x) < 14 && s.grounded) return true;
      await steer(x - s.x);
      if (!s.grounded || s.mode !== 'play') return false;
      const slime = s.slimes.find((e) => Math.abs(e.y - s.feet) < 80 && (e.x - s.x) * dir > 0 && Math.abs(e.x - s.x) < 190);
      if (slime) {
        await hop((st) => st.slimes.find((e) => Math.abs(e.x - slime.x) < 90)?.x ?? x);
      } else if (edges.some((e) => (e - s.x) * dir > 0 && (e - s.x) * dir < 60)) await hop(() => x);
      return false;
    }, 20000);
    await release();
  };
  return { key, steer, release, see, until, hop, runTo };
}

const DEV = 'http://127.0.0.1:5199/';
const suites = {
  async feel() {
    const { page, errors, shot } = await open(DEV);
    const p = player(page);
    await shot('01-start');
    console.log('fps', await page.evaluate(() => Math.round(window.game.loop.actualFps)));
    const apex = async (ms) => {
      const y0 = (await p.see()).feet;
      await page.keyboard.down('ArrowUp');
      await page.waitForTimeout(ms);
      if (ms < 200) await page.keyboard.up('ArrowUp');
      let top = y0;
      await p.until((s) => { top = Math.min(top, s.feet); return s.grounded; });
      const again = await p.see();
      await page.waitForTimeout(150);
      const still = (await p.see()).grounded && again.grounded;
      await page.keyboard.up('ArrowUp');
      return [(y0 - top) / T, still];
    };
    const [tap] = await apex(30);
    const [full, still] = await apex(250);
    check('tap jump is a short hop', tap > 0.5 && tap < 1.8, tap.toFixed(2) + ' tiles');
    check('held jump is full height', full > 3 && full < 3.5, full.toFixed(2) + ' tiles');
    check('holding jump does not repeat', still);

    for (const [l, r] of [['a', 'd'], ['ArrowLeft', 'ArrowRight']]) {
      await page.waitForTimeout(250);
      const x0 = (await p.see()).x;
      await page.keyboard.down(r);
      await page.waitForTimeout(250);
      const right = await p.see();
      await page.keyboard.up(r);
      await page.keyboard.down(l);
      await page.waitForTimeout(250);
      const left = await p.see();
      await page.keyboard.up(l);
      check(`${l} / ${r} move`, right.x > x0 + 50 && left.vx < 0, `${Math.round(x0)} > ${Math.round(right.x)} > ${Math.round(left.x)}`);
    }

    // Buffered press: a second press shortly before landing still jumps.
    await page.waitForTimeout(200);
    await page.keyboard.press('Space', { delay: 250 });
    await p.until((s) => s.vy > 0 && s.feet > 592 - 75);
    await page.keyboard.down('Space');
    await page.waitForTimeout(150);
    check('press just before landing is buffered', (await p.see()).vy < 0);
    await page.keyboard.up('Space');

    // Coyote: clear the first slime, run off the edge at x=1024, then jump.
    await p.until((s) => s.grounded);
    await p.runTo(1000, []);
    await page.keyboard.down('ArrowRight');
    await p.until((s) => !s.grounded);
    await page.keyboard.down('Space');
    await page.waitForTimeout(50);
    check('late jump off a ledge works', (await p.see()).vy < 0);
    await shot('02-jump');
    await page.keyboard.up('Space');
    await page.keyboard.up('ArrowRight');

    // Falling in a gap costs no hearts and returns to solid ground.
    await page.evaluate(() => window.game.scene.getScene('play').fox.teleport(17 * 64, 500));
    const before = await p.see();
    await p.until((s) => s.feet > 700, 3000);
    const back = await p.until((s) => s.grounded, 3000);
    check('fall returns to ground without losing a heart', back.hearts === before.hearts, `x ${Math.round(back.x)}`);

    await page.evaluate(() => window.game.scene.getScene('play').fox.teleport(113 * 64, 590));
    await page.waitForTimeout(1300);
    await shot('03-door-closed');
    await page.keyboard.press('ArrowRight', { delay: 90 });
    await page.waitForTimeout(200);
    check('closed door does not win', (await p.see()).state === 'play');
    check('no page errors (feel)', errors.length === 0, errors.join(' | '));
    await page.close();
  },

  async lose() {
    const { page, errors, shot, status } = await open(DEV, undefined, 2); // high-DPI screen
    const p = player(page);
    for (let h = 2; h >= 0; h--) {
      let x0;
      await p.until(async (s) => {
        if (s.hearts === h) return true;
        x0 = s.x;
        await p.steer(s.slimes[0].x - s.x, 4);
        return false;
      }, 15000);
      const s = await p.see();
      if (h === 2) {
        await p.release();
        await page.waitForTimeout(140);
        await shot('04-hurt');
        const k = await p.until((st) => st.grounded);
        check('slime knocks the fox back', k.x < x0 - 60, `${Math.round(x0)} > ${Math.round(k.x)}`);
        await page.waitForTimeout(200);
        check('one touch costs one heart', (await p.see()).hearts === 2);
      }
      if (s.state === 'lost') break;
    }
    await p.release();
    await page.waitForTimeout(1500);
    check('three touches end the game', (await status()).startsWith('Game over'));
    await shot('05-lose');
    await page.mouse.click(640, 460);
    await page.waitForTimeout(600);
    const s = await p.see();
    check('button restarts', s.state === 'play' && s.hearts === 3 && s.n === 0 && s.slimes.length === 9);
    check('no page errors (lose)', errors.length === 0, errors.join(' | '));
    await page.close();
  },

  async win() {
    const { page, errors, shot, status } = await open(DEV);
    const p = player(page);
    const edges = await page.evaluate(async () => {
      const { GROUND } = await import('/src/level.ts');
      return GROUND.flatMap((g, i) => {
        const next = GROUND[i + 1];
        return next && (next.from > g.to || next.h > g.h) ? [g.to * 64] : [];
      });
    });
    const t0 = Date.now();
    const go = (x) => p.runTo(x * T, edges);
    const hop = (x) => p.hop(x * T);
    const route = [
      [go, 8.5], [hop, 8.5], [go, 22.7], [hop, 25.5], [go, 33], [hop, 33], [go, 35.2], [hop, 40], [go, 41],
      [hop, 43.5], [go, 44.4], [hop, 48.5], [go, 53], [go, 60.5], [hop, 65], [go, 65], [hop, 65], [go, 67.2],
      [hop, 71], [go, 71.5], [hop, 75.3], [go, 77], [hop, 79.5], [go, 80.4], [hop, 84.5], [go, 89.2], [hop, 94], [go, 94.4], [hop, 96.5],
      [go, 103], [hop, 105.5], [go, 106],
    ];
    const snaps = { 3: '06-run', 10: '07-mid', 17: '08-late', 24: '09-high' };
    for (const [i, [act, x]] of route.entries()) {
      await act(x);
      if (snaps[i]) await shot(snaps[i]);
    }
    const s = await p.see();
    check('all ten berries reachable', s.n === 10, `${s.n} berries, ${s.hearts} hearts, ${s.slimes.length} slimes left`);
    await shot('10-door-opens');
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(400);
    await shot('11-run-to-door');
    await p.until((st) => st.state === 'won', 6000);
    await page.keyboard.up('ArrowRight');
    await page.waitForTimeout(1700);
    check('open door wins', (await status()).startsWith('You win'), `${((Date.now() - t0) / 1000).toFixed(0)} s run`);
    await shot('12-win');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    const r = await p.see();
    check('Enter restarts after a win', r.state === 'play' && r.n === 0 && r.hearts === 3);
    check('no page errors (win)', errors.length === 0, errors.join(' | '));
    await page.close();
  },

  async dist() {
    const url = new URL('../dist/index.html', import.meta.url).href;
    const { page, errors, shot, status } = await open(url, { width: 1024, height: 600 });
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('Hearts 2'), null, { timeout: 8000 });
    check('dist: moves and takes damage', true, await status());
    await page.keyboard.up('ArrowRight');
    for (let i = 0; i < 60 && !(await status()).includes('Game over'); i++) {
      await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight', { delay: i % 2 ? 230 : 330 });
      await page.waitForTimeout(400);
    }
    check('dist: can lose', (await status()).includes('Game over'));
    await page.waitForTimeout(600);
    await shot('13-dist-lose');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('Hearts 3'), null, { timeout: 3000 });
    await page.waitForTimeout(500);
    await shot('14-dist-restart');
    check('dist: restarts', true, await status());
    check('dist: no debug global', await page.evaluate(() => !(window.game instanceof Object && 'scene' in window.game)));
    check('no page errors (dist)', errors.length === 0, errors.join(' | '));
    await page.close();
  },
};

for (const [name, run] of Object.entries(suites)) {
  if (only && only !== name) continue;
  try {
    await run();
  } catch (e) {
    check(name, false, e.message);
    for (const pg of browser.contexts().flatMap((c) => c.pages())) {
      await pg.screenshot({ path: `${OUT}fail-${name}.png` });
      await pg.close();
    }
  }
}
await browser.close();
await server.close();
process.exit(failures ? 1 : 0);
