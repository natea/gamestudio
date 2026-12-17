// Fox Berries: entry point. Canvas sizing, keyboard + touch input, camera, game loop.
import { WORLD, LEVEL } from './level.js';
import { newGame, update, testSlime, testBerries, testHurt, testDoor } from './game.js';
import { drawBackground, drawPlatforms, drawBerry, drawSlime, drawFox, drawDoor, drawHUD, drawScreen } from './draw.js';

const canvas = document.getElementById('view');
const context = canvas.getContext('2d');
let width = 0, height = 0, scale = 1, viewW = 0;

function resize() {
  const ratio = Math.min(devicePixelRatio, 2);
  width = innerWidth; height = innerHeight;
  canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  scale = height / WORLD.viewH;
  viewW = width / scale;
}
addEventListener('resize', resize);
resize();

let g = newGame();
const input = { left: false, right: false, jumpHeld: false };

function restart() {
  g = newGame();
  input.left = input.right = false; input.jumpHeld = false;
}
function pressJump() { g.fox.jumpBuf = 0.12; input.jumpHeld = true; }

const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyA', 'KeyD', 'KeyW'];
addEventListener('keydown', event => {
  if (GAME_KEYS.includes(event.code)) event.preventDefault();
  if (event.repeat) return;
  switch (event.code) {
    case 'ArrowLeft': case 'KeyA': input.left = true; break;
    case 'ArrowRight': case 'KeyD': input.right = true; break;
    case 'Space': case 'ArrowUp': case 'KeyW':
      if (g.state === 'play') pressJump(); else restart();
      break;
    case 'KeyR': restart(); break;
    case 'KeyT': testSlime(g); break;   // test: slime right in front
    case 'KeyB': testBerries(g); break; // test: all berries collected
    case 'KeyK': testHurt(g); break;    // test: lose a heart
    case 'KeyG': testDoor(g); break;    // test: stand by the door
  }
});
addEventListener('keyup', event => {
  switch (event.code) {
    case 'ArrowLeft': case 'KeyA': input.left = false; break;
    case 'ArrowRight': case 'KeyD': input.right = false; break;
    case 'Space': case 'ArrowUp': case 'KeyW': input.jumpHeld = false; break;
  }
});

// Touch zones: left quarter = move left, next quarter = move right, right half = jump.
const pointers = new Map();
function zoneOf(x) { return x < width * 0.25 ? 'left' : x < width * 0.5 ? 'right' : 'jump'; }
function applyPointers() {
  input.left = false; input.right = false;
  let jump = false;
  for (const zone of pointers.values()) {
    if (zone === 'left') input.left = true;
    else if (zone === 'right') input.right = true;
    else jump = true;
  }
  if (jump && !input.jumpHeld) pressJump();
  input.jumpHeld = jump;
}
canvas.addEventListener('pointerdown', event => {
  if (g.state !== 'play') { restart(); return; }
  pointers.set(event.pointerId, zoneOf(event.clientX));
  applyPointers();
});
const releasePointer = event => { pointers.delete(event.pointerId); applyPointers(); };
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05); // clamped: no jump after a pause
  last = now;
  update(g, input, dt);
  const camX = Math.max(0, Math.min(WORLD.width - viewW, g.fox.x - viewW * 0.42));
  context.save();
  context.scale(scale, scale);
  drawBackground(context, camX, viewW, g.time);
  context.translate(-camX, 0);
  drawPlatforms(context, LEVEL.platforms);
  drawDoor(context, LEVEL.door, g.doorOpen, g.time);
  for (const b of g.berries) drawBerry(context, b, g.time);
  for (const s of g.slimes) drawSlime(context, s, g.time);
  drawFox(context, g.fox, g.time);
  context.restore();
  context.save();
  context.scale(scale, scale);
  drawHUD(context, g, camX, viewW);
  drawScreen(context, g, camX, viewW);
  context.restore();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.wangpState = () => ({
  state: g.state, hearts: g.hearts, berries: g.collected, doorOpen: g.doorOpen,
  fox: [Math.round(g.fox.x), Math.round(g.fox.y)], onGround: g.fox.onGround,
  slimes: g.slimes.map(s => [Math.round(s.x), s.squashed > 0 ? 'squashed' : 'alive']),
});
