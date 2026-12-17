// All cartoon rendering: forest background, platforms, berries, slimes, door, fox, HUD, screens.
import { WORLD } from './level.js';

const TAU = Math.PI * 2;
const pseudo = i => { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function treeLayer(ctx, camX, viewW, p, color, scale) {
  const spacing = 250, off = camX * p;
  const start = Math.floor(off / spacing) - 1;
  for (let i = start; i < start + viewW / spacing + 3; i++) {
    const x = i * spacing + pseudo(i) * 130 - off + camX;
    const h = (150 + pseudo(i + 99) * 90) * scale;
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(x - 8 * scale, WORLD.groundY - h * 0.5, 16 * scale, h * 0.5);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, WORLD.groundY - h * 0.62, 52 * scale, 0, TAU);
    ctx.arc(x - 40 * scale, WORLD.groundY - h * 0.45, 38 * scale, 0, TAU);
    ctx.arc(x + 40 * scale, WORLD.groundY - h * 0.45, 38 * scale, 0, TAU);
    ctx.fill();
  }
}

export function drawBackground(ctx, camX, viewW, t) {
  const sky = ctx.createLinearGradient(0, 0, 0, WORLD.viewH);
  sky.addColorStop(0, '#aee7f7'); sky.addColorStop(0.6, '#d8f3e3'); sky.addColorStop(1, '#eaf7d9');
  ctx.fillStyle = sky;
  ctx.fillRect(camX, 0, viewW, WORLD.viewH);
  ctx.fillStyle = 'rgba(255, 236, 150, 0.9)';
  ctx.beginPath(); ctx.arc(camX + viewW * 0.82, 90, 44, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 8; i++) {
    const cx = ((i * 617 + 120 - camX * 0.15) % (viewW + 300) + viewW + 300) % (viewW + 300) - 150 + camX;
    const cy = 55 + (i * 53) % 90, r = 16 + (i % 3) * 6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU); ctx.arc(cx + r, cy + 4, r * 0.8, 0, TAU); ctx.arc(cx - r, cy + 5, r * 0.7, 0, TAU);
    ctx.fill();
  }
  treeLayer(ctx, camX, viewW, 0.35, '#a8d8a0', 0.8);
  treeLayer(ctx, camX, viewW, 0.65, '#7cc178', 1);
}

export function drawPlatforms(ctx, platforms) {
  for (const p of platforms) {
    ctx.fillStyle = '#8a5a33';
    roundRect(ctx, p.x, p.y, p.w, p.h, 10); ctx.fill();
    ctx.fillStyle = '#67c15e';
    roundRect(ctx, p.x, p.y, p.w, Math.min(18, p.h), 9); ctx.fill();
  }
}

export function drawBerry(ctx, b, t) {
  if (b.taken) return;
  const y = b.y + Math.sin(t * 3 + b.x) * 4;
  const glow = ctx.createRadialGradient(b.x, y, 2, b.x, y, 26);
  glow.addColorStop(0, 'rgba(255,120,200,0.55)'); glow.addColorStop(1, 'rgba(255,120,200,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(b.x, y, 26, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e8467c';
  ctx.beginPath(); ctx.arc(b.x, y, 10, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath(); ctx.arc(b.x - 3, y - 3, 3, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#4c8f3f'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(b.x, y - 9); ctx.quadraticCurveTo(b.x + 4, y - 16, b.x + 9, y - 14); ctx.stroke();
}

export function drawSlime(ctx, s, t) {
  if (s.squashed <= 0 && s.squashed !== 0) return;
  const flat = s.squashed > 0 ? 0.35 : 1 + Math.sin(t * 6 + s.x1) * 0.06;
  const ry = 20 * flat, rx = 24 * (2 - flat) * 0.9;
  const cy = WORLD.groundY - ry;
  ctx.fillStyle = '#57b84a';
  ctx.beginPath(); ctx.ellipse(s.x, cy, rx, ry, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(s.x - rx * 0.35, cy - ry * 0.4, rx * 0.3, ry * 0.25, -0.4, 0, TAU); ctx.fill();
  if (s.squashed > 0) return;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(s.x - 8, cy - 4, 5.5, 0, TAU); ctx.arc(s.x + 8, cy - 4, 5.5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(s.x - 7 + s.dir * 2, cy - 4, 2.5, 0, TAU); ctx.arc(s.x + 9 + s.dir * 2, cy - 4, 2.5, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#2c6e28'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(s.x, cy + 5, 6, 0.2, Math.PI - 0.2); ctx.stroke();
}

export function drawDoor(ctx, door, open, t) {
  const x = door.x, y = door.y;
  ctx.fillStyle = '#9aa0a8';
  roundRect(ctx, x - 34, y - 102, 68, 102, 8); ctx.fill();
  if (open) {
    const glow = ctx.createRadialGradient(x, y - 45, 5, x, y - 45, 90);
    glow.addColorStop(0, 'rgba(255,220,110,0.6)'); glow.addColorStop(1, 'rgba(255,220,110,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y - 45, 90, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = open ? '#ffd76e' : '#6b4a2b';
  roundRect(ctx, x - 24, y - 92, 48, 92, 6); ctx.fill();
  if (open) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 5; i++) {
      const a = t * 2 + i * 1.3;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 30, y - 45 + Math.sin(a * 1.4) * 35, 2.5, 0, TAU); ctx.fill();
    }
  } else {
    ctx.fillStyle = '#3d2a17';
    ctx.beginPath(); ctx.arc(x, y - 48, 9, 0, TAU); ctx.fill();
    ctx.fillRect(x - 3, y - 48, 6, 14);
  }
}

export function drawFox(ctx, f, t) {
  if (f.invuln > 0 && Math.floor(t * 12) % 2 === 0) return;
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(f.face, 1);
  const run = f.onGround && Math.abs(f.vx) > 20 ? Math.sin(f.runTime * 16) : 0;
  const air = !f.onGround;
  // tail
  ctx.save();
  ctx.rotate(Math.sin(t * 6) * 0.1 - 0.15);
  ctx.fillStyle = '#e8762c';
  ctx.beginPath(); ctx.ellipse(-24, 4, 15, 8, -0.45, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(-33, -2, 6.5, 0, TAU); ctx.fill();
  ctx.restore();
  // legs
  ctx.strokeStyle = '#c85f1e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  const l1 = air ? 4 : run * 8, l2 = air ? -4 : -run * 8;
  ctx.beginPath();
  ctx.moveTo(-7, 10); ctx.lineTo(-7 + l1, 20);
  ctx.moveTo(7, 10); ctx.lineTo(7 + l2, 20);
  ctx.stroke();
  // body
  ctx.fillStyle = '#e8762c';
  ctx.beginPath(); ctx.ellipse(0, 3, 15, 12, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(2, 8, 9, 6, 0, 0, TAU); ctx.fill();
  // head
  ctx.fillStyle = '#e8762c';
  ctx.beginPath(); ctx.arc(11, -9, 11, 0, TAU); ctx.fill();
  ctx.beginPath(); // ears
  ctx.moveTo(4, -16); ctx.lineTo(7, -26); ctx.lineTo(11, -17);
  ctx.moveTo(12, -17); ctx.lineTo(16, -26); ctx.lineTo(19, -16);
  ctx.fill();
  ctx.fillStyle = '#fff'; // muzzle
  ctx.beginPath(); ctx.ellipse(17, -6, 6, 4.5, 0.2, 0, TAU); ctx.fill();
  ctx.fillStyle = '#33221a';
  ctx.beginPath(); ctx.arc(22, -7, 2.2, 0, TAU); ctx.fill(); // nose
  ctx.beginPath(); ctx.arc(12, -11, 2, 0, TAU); ctx.fill(); // eye
  // red scarf
  ctx.fillStyle = '#d93a3a';
  roundRect(ctx, 2, -3, 15, 6, 3); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(3, 0);
  ctx.lineTo(-8 - Math.abs(run) * 3, 4 + Math.sin(t * 9) * 3);
  ctx.lineTo(-4, 8 + Math.sin(t * 9) * 2);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function heart(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.4, y - r * 0.2, x - r * 0.7, y - r * 1.1, x, y - r * 0.35);
  ctx.bezierCurveTo(x + r * 0.7, y - r * 1.1, x + r * 1.4, y - r * 0.2, x, y + r * 0.9);
  ctx.fill();
}

export function drawHUD(ctx, g, camX, viewW) {
  for (let i = 0; i < 3; i++) heart(ctx, camX + 30 + i * 42, 34, 15, i < g.hearts ? '#e84a5f' : 'rgba(40,40,40,0.25)');
  drawBerry(ctx, { x: camX + viewW - 100, y: 34, taken: false }, 0);
  ctx.fillStyle = '#2c5e35';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`${g.collected} / 10`, camX + viewW - 82, 36);
}

export function drawScreen(ctx, g, camX, viewW) {
  if (g.state === 'play') return;
  ctx.fillStyle = 'rgba(20, 30, 25, 0.55)';
  ctx.fillRect(camX, 0, viewW, WORLD.viewH);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = g.state === 'win' ? '#ffd76e' : '#ff8a8a';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText(g.state === 'win' ? 'You win!' : 'Game over', camX + viewW / 2, WORLD.viewH / 2 - 40);
  ctx.fillStyle = '#fff';
  ctx.font = '24px system-ui, sans-serif';
  ctx.fillText(g.state === 'win' ? 'The fox reached the door with all ten berries.' : 'The fox ran out of hearts.', camX + viewW / 2, WORLD.viewH / 2 + 8);
  ctx.fillText('Press R or tap to restart', camX + viewW / 2, WORLD.viewH / 2 + 48);
}
