import Phaser from 'phaser';
import { RUN_FRAMES } from './art';
import { input } from './input';

export const TICK_RATE = 120;
const DT = 1 / TICK_RATE;
const ticks = (s: number) => Math.round(s * TICK_RATE);

// Jump: 211 units (3.3 tiles) high, 0.36 s to the top, falling 1.6x faster than rising.
const RISE_G = (2 * 211) / 0.36 ** 2;
const FALL_G = RISE_G * 1.6;
const JUMP_V = RISE_G * 0.36;
const JUMP_CUT = 0.45;
const MAX_FALL = 1150;
const RUN = 410;
const ACCEL = RUN / 0.08;
const BRAKE = RUN / 0.06;
const AIR = 0.7;
const COYOTE = ticks(0.1);
const BUFFER = ticks(0.12);
const NEVER = -1e9;
const W = 38;
const H = 66;
const INK = 0x2a1b3d;
const SCARF = 0xe8323f;

/** The physics body is an invisible zone; the sprite follows it and is free to squash. */
export class Fox {
  readonly body: Phaser.Physics.Arcade.Body;
  readonly zone: Phaser.GameObjects.Zone;
  readonly sprite: Phaser.GameObjects.Image;
  facing = 1;
  mode: 'play' | 'hurt' | 'enter' | 'dead' = 'play';
  grounded = false;
  prevBottom = 0;
  onJump = () => {};
  onLand = (_speed: number) => {};

  private stretch = { x: 1, y: 1 };
  private tick = 0;
  private pressTick = NEVER;
  private groundTick = NEVER;
  private canCut = false;
  private hurtUntil = 0;
  private safeUntil = 0;
  private lastFall = 0;
  private runPhase = 0;
  private scarf: { x: number; y: number; px: number; py: number }[] = [];
  private ribbon: Phaser.GameObjects.Graphics;

  constructor(private scene: Phaser.Scene, x: number, y: number) {
    this.zone = scene.add.zone(x, y - H / 2, W, H);
    scene.physics.add.existing(this.zone);
    this.body = this.zone.body as Phaser.Physics.Arcade.Body;
    this.body.setCollideWorldBounds(true);
    this.ribbon = scene.add.graphics().setDepth(21);
    this.sprite = scene.add.image(x, y, 'fox-idle').setOrigin(0.5, 116 / 128).setDepth(20);
    for (let i = 0; i < 6; i++) this.scarf.push({ x: x - i * 7, y: y - 34, px: x - i * 7, py: y - 34 });
  }

  // Read from the body position, which is current inside physics ticks and end-screen tweens.
  get x() { return this.body.position.x + W / 2; }
  get midY() { return this.body.position.y + H / 2; }
  get feet() { return this.body.position.y + H; }
  get invulnerable() { return this.tick < this.safeUntil; }
  pressJump() { this.pressTick = this.tick; }

  /** One fixed physics tick, after collisions were resolved. */
  step() {
    const b = this.body;
    const v = b.velocity;
    this.tick++;
    const wasGrounded = this.grounded;
    // Arcade clears contact flags once per frame, not per step, so ignore them while rising.
    this.grounded = b.blocked.down && v.y >= 0;
    if (this.grounded) {
      this.groundTick = this.tick;
      this.canCut = false;
      if (!wasGrounded) this.onLand(this.lastFall);
    }

    if (this.mode === 'hurt' && this.tick >= this.hurtUntil) this.mode = 'play';
    const control = this.mode === 'play';
    const dir = control ? input.dir : 0;

    if (this.mode !== 'hurt') {
      if (dir) this.facing = dir;
      const rate = (dir && dir * v.x >= 0 ? ACCEL : BRAKE) * (this.grounded ? 1 : AIR) * DT;
      const target = dir * RUN;
      v.x = v.x < target ? Math.min(target, v.x + rate) : Math.max(target, v.x - rate);
    }

    if (control && this.tick - this.pressTick <= BUFFER && this.tick - this.groundTick <= COYOTE) {
      v.y = -JUMP_V;
      this.pressTick = this.groundTick = NEVER;
      this.canCut = true;
      this.squash(0.78, 1.25);
      this.onJump();
    }
    if (this.canCut && v.y < 0 && !input.jump) {
      v.y *= JUMP_CUT;
      this.canCut = false;
    }
    v.y = Math.min(v.y + (v.y > 0 ? FALL_G : RISE_G) * DT, MAX_FALL);
    this.lastFall = v.y;
    this.prevBottom = this.feet;
  }

  bounce() {
    this.leaveGround(-JUMP_V * (input.jump ? 0.95 : 0.62));
    this.squash(0.8, 1.22);
  }

  hurt(fromX: number) {
    const away = this.x < fromX ? -1 : 1;
    this.facing = -away;
    this.body.velocity.x = away * 430;
    this.leaveGround(-620);
    this.mode = 'hurt';
    this.hurtUntil = this.tick + ticks(0.34);
    this.protect(1.6);
  }

  private leaveGround(vy: number) {
    this.body.velocity.y = vy;
    this.canCut = false;
    this.groundTick = this.pressTick = NEVER;
  }
  protect(seconds: number) { this.safeUntil = this.tick + ticks(seconds); }

  teleport(x: number, y: number) {
    this.body.reset(x, y - H / 2);
    this.mode = 'play';
    this.grounded = false;
    this.lastFall = 0;
    this.pressTick = this.groundTick = NEVER;
    for (const p of this.scarf) {
      p.x = p.px = x;
      p.y = p.py = y - 34;
    }
  }

  squash(x: number, y: number) {
    this.scene.tweens.killTweensOf(this.stretch);
    Object.assign(this.stretch, { x, y });
    this.scene.tweens.add({ targets: this.stretch, x: 1, y: 1, duration: 260, ease: 'Back.easeOut' });
  }

  /** Per-frame visuals. */
  draw(time: number, dt: number, frozen: boolean) {
    const v = this.body.velocity;
    const speed = Math.abs(v.x);
    let frame = time % 3400 < 130 ? 'blink' : 'idle';
    let breathe = Math.sin(time / 330) * 0.016;
    if (this.mode === 'hurt' || this.mode === 'dead') frame = 'hurt';
    else if (this.mode === 'enter') frame = 'cheer';
    else if (!this.grounded && this.tick - this.groundTick > 4) frame = v.y < 60 ? 'jump' : 'fall';
    else if (speed > 40) {
      this.runPhase = (this.runPhase + speed * dt * 0.047) % RUN_FRAMES;
      frame = 'run' + Math.floor(this.runPhase);
    }
    if (frame !== 'idle' && frame !== 'blink') breathe = 0;

    const alpha = this.invulnerable && this.mode === 'play' && Math.floor(time / 80) % 2 === 0 ? 0.35 : 1;
    this.sprite
      .setTexture('fox-' + frame)
      .setPosition(this.x, this.feet + 1)
      .setScale(0.5 * this.stretch.x * this.facing * (1 - breathe), 0.5 * this.stretch.y * (1 + breathe))
      .setAlpha(alpha);
    if (!frozen) this.simScarf(time, Math.min(dt, 1 / 30) * 60);
    this.drawScarf(alpha);
  }

  private simScarf(time: number, f: number) {
    const head = this.scarf[0];
    head.x = this.x - this.facing * 10;
    head.y = this.feet - 35 * this.stretch.y;
    for (let i = 1; i < this.scarf.length; i++) {
      const p = this.scarf[i];
      const vx = (p.x - p.px) * 0.82;
      const vy = (p.y - p.py) * 0.82;
      p.px = p.x;
      p.py = p.y;
      p.x += vx * f - this.facing * 0.95 * f;
      p.y += vy * f + (0.42 + Math.sin(time / 130 - i * 0.9) * 0.5) * f;
    }
    for (let k = 0; k < 4; k++) {
      for (let i = 1; i < this.scarf.length; i++) {
        const a = this.scarf[i - 1];
        const p = this.scarf[i];
        const d = Math.hypot(p.x - a.x, p.y - a.y) || 1;
        p.x = a.x + ((p.x - a.x) / d) * 7;
        p.y = a.y + ((p.y - a.y) / d) * 7;
      }
    }
  }

  private drawScarf(alpha: number) {
    const g = this.ribbon.clear().setAlpha(alpha);
    for (const [color, extra] of [[INK, 3.6], [SCARF, 0]]) {
      g.fillStyle(color);
      for (let i = 0; i < this.scarf.length - 1; i++) {
        const a = this.scarf[i];
        const p = this.scarf[i + 1];
        for (let t = 0; t < 1; t += 0.2) {
          g.fillCircle(a.x + (p.x - a.x) * t, a.y + (p.y - a.y) * t, 3 + (i + t) * 0.5 + extra);
        }
      }
    }
  }
}
