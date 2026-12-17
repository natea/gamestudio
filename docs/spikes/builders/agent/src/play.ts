import Phaser from 'phaser';
import { bakeArt, FONT, INK } from './art';
import { Fox, TICK_RATE } from './fox';
import { input, isJump } from './input';
import { BERRIES, DOOR_X, GROUND, PLATFORMS, RES, SLIMES, START_X, TILE, VIEW_H, VIEW_W, WORLD_W, yAt } from './level';
import { isMuted, sfx, toggleMute, unlock } from './sfx';

type Img = Phaser.GameObjects.Image;
interface Slime { img: Img; x: number; y: number; dir: number; speed: number; min: number; max: number; alive: boolean }
interface Berry { img: Img; glow: Img; x: number; y: number; taken: boolean }

const TOTAL = BERRIES.length;
const MAX_HEARTS = 3;
const SLIME_HALF = 25;
const SLIME_H = 34;
const LOOK_AHEAD = 110;

export class PlayScene extends Phaser.Scene {
  hearts = MAX_HEARTS;
  collected = 0;
  state: 'play' | 'won' | 'lost' = 'play';
  fox!: Fox;
  slimes: Slime[] = [];
  berries: Berry[] = [];

  private door!: Img;
  private doorGlow!: Img;
  private bubble!: Phaser.GameObjects.Container;
  private bubbleText!: Phaser.GameObjects.Text;
  private heartIcons: Img[] = [];
  private countText!: Phaser.GameObjects.Text;
  private countIcon!: Img;
  private toastText?: Phaser.GameObjects.Text;
  private puffs!: Phaser.GameObjects.Particles.ParticleEmitter;
  private stars!: Phaser.GameObjects.Particles.ParticleEmitter;
  private safe = { x: 0, y: 0 };
  private look = 0;
  private freeze = 0;
  private canRestart = false;

  constructor() { super('play'); }

  init() {
    this.hearts = MAX_HEARTS;
    this.collected = 0;
    this.state = 'play';
    this.slimes = [];
    this.berries = [];
    this.heartIcons = [];
    this.toastText = undefined;
    this.safe = { x: START_X, y: yAt(0) };
    this.look = 0;
    this.freeze = 0;
    this.canRestart = false;
  }

  create() {
    bakeArt(this);
    // Origin 0 keeps scroll-factor-0 objects (sky, HUD) in plain 1280x720 coordinates.
    this.cameras.main.setOrigin(0, 0).setZoom(RES);
    this.physics.world.setBounds(0, -2000, WORLD_W, 6000);

    this.buildScenery();
    const solids = this.buildTerrain();
    this.buildObjects();
    this.puffs = this.add.particles(0, 0, 'puff', {
      speed: { min: 30, max: 150 }, angle: { min: 180, max: 360 }, scale: { start: 0.5, end: 0 },
      lifespan: { min: 250, max: 480 }, emitting: false,
    }).setDepth(22);
    this.stars = this.add.particles(0, 0, 'star', {
      speed: { min: 60, max: 260 }, scale: { start: 0.6, end: 0 }, rotate: { min: 0, max: 180 },
      lifespan: { min: 300, max: 600 }, emitting: false,
    }).setDepth(23);

    this.fox = new Fox(this, START_X, yAt(0));
    this.fox.onJump = () => {
      sfx.jump();
      this.puff(5);
    };
    this.fox.onLand = (speed) => {
      if (speed < 300) return;
      this.fox.squash(1.22, 0.8);
      this.puff(6);
    };
    this.physics.add.collider(this.fox.zone, solids);
    this.physics.world.on(Phaser.Physics.Arcade.Events.WORLD_STEP, this.step, this);
    this.buildHud();

    input.onPress = (code) => this.press(code);
    this.cameras.main.fadeIn(250, 29, 24, 56);
    this.reportProgress();
  }

  // -------------------------------------------------------------- building

  private buildScenery() {
    this.add.image(0, 0, 'sky').setOrigin(0).setScale(0.5).setScrollFactor(0).setDepth(-10);
    const layers: [string, number][] = [['forest-far', 0.12], ['forest-mid', 0.28], ['forest-near', 0.5]];
    layers.forEach(([key, factor], i) => {
      const n = Math.ceil((VIEW_W + (WORLD_W - VIEW_W) * factor) / VIEW_W);
      for (let k = 0; k < n; k++) {
        this.add.image(k * VIEW_W, 0, key).setOrigin(0).setScale(0.5).setScrollFactor(factor, 0).setDepth(-9 + i);
      }
    });
    const r = new Phaser.Math.RandomDataGenerator(['glowberries']);
    for (const s of GROUND) {
      for (let x = s.from + 1.2; x < s.to - 1; x += r.realInRange(1.8, 4)) {
        const bush = r.frac() < 0.65;
        if (Math.abs(x * TILE - DOOR_X) < 200 || (x > 3 && x < 8)) continue;
        this.add.image(x * TILE, yAt(s.h) + 3, bush ? 'bush' : 'mushroom').setOrigin(0.5, bush ? 66 / 70 : 42 / 44)
          .setScale(0.5 * r.realInRange(0.8, 1.25)).setDepth(1);
      }
    }
    // fireflies
    this.add.particles(0, 0, 'glow', {
      x: { min: 0, max: WORLD_W }, y: { min: 180, max: 560 }, scale: { min: 0.03, max: 0.08 }, tint: 0xffe08a,
      alpha: { onEmit: () => 0, onUpdate: (_p: unknown, _k: string, t: number) => Math.sin(t * Math.PI) },
      speed: { min: 6, max: 24 }, lifespan: 4500, frequency: 45, blendMode: 'ADD', advance: 4500,
    }).setDepth(2);
  }

  private buildTerrain() {
    const solids: Phaser.GameObjects.Zone[] = [];
    const solid = (x: number, y: number, w: number, h: number) => {
      const z = this.add.zone(x + w / 2, y + h / 2, w, h);
      this.physics.add.existing(z, true);
      solids.push(z);
      return z.body as unknown as Phaser.Physics.Arcade.StaticBody;
    };
    GROUND.forEach((s, i) => {
      this.add.image(s.from * TILE, yAt(s.h) - 12, 'ground' + i).setOrigin(0).setScale(0.5).setDepth(5);
      solid(s.from * TILE, yAt(s.h), (s.to - s.from) * TILE, 600);
      const gap = (GROUND[i + 1]?.from ?? s.to) - s.to;
      if (gap) this.add.image(s.to * TILE - 4, VIEW_H - 170, 'pit').setOrigin(0).setDisplaySize(gap * TILE + 8, 200).setDepth(3);
    });
    for (const p of PLATFORMS) {
      const n = p.to - p.from;
      this.add.image(p.from * TILE, yAt(p.h) - 8, 'platform' + n).setOrigin(0).setScale(0.5).setDepth(6);
      const b = solid(p.from * TILE, yAt(p.h), n * TILE, 26);
      b.checkCollision.down = b.checkCollision.left = b.checkCollision.right = false;
    }
    return solids;
  }

  private buildObjects() {
    this.add.image(5.6 * TILE, yAt(0) + 2, 'sign').setOrigin(0.5, 156 / 160).setScale(0.5).setDepth(4);
    this.door = this.add.image(DOOR_X, yAt(0) + 3, 'door').setOrigin(0.5, 344 / 350).setScale(0.5).setDepth(4);
    this.doorGlow = this.add.image(DOOR_X, yAt(0) - 55, 'glow').setScale(2).setTint(0xffd35c)
      .setBlendMode('ADD').setAlpha(0).setDepth(7);
    this.bubbleText = this.text(0, 0, '', 20, INK);
    this.bubble = this.add.container(DOOR_X, yAt(0) - 150, [this.add.image(0, 0, 'bubble').setScale(0.5), this.bubbleText])
      .setDepth(25).setAlpha(0);

    for (const b of BERRIES) {
      const x = b.x * TILE;
      const y = yAt(b.h);
      this.berries.push({
        x, y, taken: false,
        glow: this.add.image(x, y, 'glow').setTint(0x7cecff).setBlendMode('ADD').setDepth(9),
        img: this.add.image(x, y, 'berry').setScale(0.5).setDepth(10),
      });
    }
    for (const s of SLIMES) {
      const min = s.from * TILE + SLIME_HALF;
      const max = s.to * TILE - SLIME_HALF;
      this.slimes.push({
        min, max, x: (min + max) / 2, y: yAt(s.h), dir: -1, speed: s.speed, alive: true,
        img: this.add.image(0, 0, 'slime').setOrigin(0.5, 50 / 56).setDepth(15),
      });
    }
  }

  private buildHud() {
    const icon = (x: number, y: number, key: string) =>
      this.add.image(x, y, key).setScale(0.5).setScrollFactor(0).setDepth(100);
    icon(105, 46, 'pill');
    for (let i = 0; i < MAX_HEARTS; i++) this.heartIcons.push(icon(59 + i * 46, 46, 'heart'));
    icon(VIEW_W - 105, 46, 'pill');
    this.countIcon = icon(VIEW_W - 157, 45, 'berry');
    this.countText = this.text(VIEW_W - 88, 46, `0 / ${TOTAL}`, 26, '#fff1dc').setScrollFactor(0).setDepth(100);
  }

  // -------------------------------------------------------------- rules (fixed tick)

  private step() {
    const fox = this.fox;
    if (fox.mode === 'dead') return;
    const b = fox.body;
    const prevBottom = fox.prevBottom;
    const falling = b.velocity.y > 0;
    fox.step();
    if (this.state !== 'play') return;

    if (fox.grounded) {
      const g = GROUND.find((s) => Math.abs(fox.feet - yAt(s.h)) < 2 && fox.x > s.from * TILE && fox.x < s.to * TILE);
      if (g) this.safe = { x: Phaser.Math.Clamp(fox.x, (g.from + 1) * TILE, (g.to - 1) * TILE), y: yAt(g.h) };
    }
    if (b.top > VIEW_H + 60) {
      // Only slimes cost hearts. A fall just puts the fox back on the last solid ground.
      sfx.fall();
      fox.teleport(this.safe.x, this.safe.y);
      fox.protect(1.5);
      this.look = 0;
      return;
    }

    for (const berry of this.berries) {
      if (!berry.taken && Math.abs(berry.x - fox.x) < 38 && Math.abs(berry.y - fox.midY) < 52) this.take(berry);
    }

    for (const s of this.slimes) {
      if (!s.alive) continue;
      s.x += (s.dir * s.speed) / TICK_RATE;
      if (s.x <= s.min) s.dir = 1;
      if (s.x >= s.max) s.dir = -1;
      const top = s.y - SLIME_H;
      if (b.right < s.x - SLIME_HALF || b.left > s.x + SLIME_HALF || fox.feet < top || b.top > s.y) continue;
      // Coming down from above always counts as a squash, with a forgiving margin.
      if (falling && prevBottom <= top + 16) this.squash(s);
      else if (!fox.invulnerable) this.hit(s);
      if (this.hearts === 0) return;
    }

    if (this.collected === TOTAL && fox.grounded && Math.abs(fox.x - DOOR_X) < 34) this.win();
  }

  private take(berry: Berry) {
    berry.taken = true;
    this.collected++;
    berry.img.setVisible(false);
    berry.glow.setVisible(false);
    this.stars.setParticleTint(0x9df3ff);
    this.stars.explode(10, berry.x, berry.y);
    sfx.berry(this.collected);
    this.countText.setText(`${this.collected} / ${TOTAL}`);
    this.pop(this.countIcon);
    this.reportProgress();
    if (this.collected === TOTAL) this.openDoor();
  }

  private openDoor() {
    this.door.setTexture('door-open');
    this.tweens.add({ targets: this.doorGlow, alpha: 0.6, duration: 600 });
    this.tweens.add({ targets: this.doorGlow, scale: 2.5, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.time.delayedCall(250, sfx.door);
    this.toast(this.fox.x < DOOR_X ? 'The door is open! →' : '← The door is open!');
  }

  private squash(s: Slime) {
    s.alive = false;
    this.fox.bounce();
    this.freeze = 0.05;
    sfx.squash();
    s.img.setTexture('slime-flat').setOrigin(0.5, 34 / 40).setPosition(s.x, s.y + 3).setScale(0.62 * s.dir, 0.4);
    this.tweens.add({ targets: s.img, scaleX: 0.5 * s.dir, scaleY: 0.5, duration: 180, ease: 'Back.easeOut' });
    this.tweens.add({ targets: s.img, alpha: 0, delay: 450, duration: 250 });
    this.puffs.setParticleTint(0xb8ee6a);
    this.puffs.explode(12, s.x, s.y - 14);
  }

  private hit(s: Slime) {
    this.hearts--;
    const icon = this.heartIcons[this.hearts];
    icon.setTexture('heart-empty');
    this.pop(icon);
    this.fox.hurt(s.x);
    this.freeze = 0.08;
    this.cameras.main.shake(160, 0.006);
    this.stars.setParticleTint(0xffd35c);
    this.stars.explode(8, (this.fox.x + s.x) / 2, this.fox.midY);
    sfx.hurt();
    this.reportProgress();
    if (this.hearts === 0) this.lose();
  }

  private lose() {
    this.state = 'lost';
    const { body, x, facing } = this.fox;
    this.fox.mode = 'dead';
    body.setEnable(false);
    // Tumble off the bottom of the screen.
    const { y } = body.position;
    this.tweens.add({ targets: body.position, x: x - facing * 90, duration: 900, delay: 80 });
    this.tweens.chain({
      targets: body.position,
      tweens: [
        { y: y - 170, duration: 330, delay: 80, ease: 'Quad.easeOut' },
        { y: VIEW_H + 100, duration: 480, ease: 'Quad.easeIn' },
      ],
    });
    this.time.delayedCall(350, sfx.lose);
    this.time.delayedCall(900, () => this.showEnd(false));
  }

  private win() {
    this.state = 'won';
    this.fox.mode = 'enter';
    sfx.win();
    this.stars.setParticleTint(0xffd35c);
    this.stars.explode(22, DOOR_X, yAt(0) - 70);
    this.time.delayedCall(1000, () => this.showEnd(true));
  }

  // -------------------------------------------------------------- screens

  private showEnd(won: boolean) {
    const dim = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x1d1838).setOrigin(0).setScrollFactor(0).setDepth(90).setAlpha(0);
    this.tweens.add({ targets: dim, alpha: 0.55, duration: 250 });

    const button = this.add.image(0, 70, 'button').setScale(0.5);
    const badge = won
      ? [this.add.image(0, -188, 'fox-cheer').setScale(0.75)]
      : [-58, 0, 58].map((x) => this.add.image(x, -162, 'heart-empty').setScale(0.7));
    const panel = this.add.container(VIEW_W / 2, VIEW_H / 2 + 30, [
      this.add.image(0, 0, 'panel').setScale(0.5),
      ...badge,
      this.text(0, -68, won ? 'You made it home!' : 'Oh no, little fox!', 40, INK),
      this.text(0, -16, won ? `All ${TOTAL} glowberries, safe and sound.` : `You found ${this.collected} of ${TOTAL} glowberries.`, 22, '#63425f'),
      button,
      this.text(0, 66, won ? 'Play again' : 'Try again', 28, '#fff1dc'),
      this.text(0, 122, 'or press Enter', 16, '#7a5470'),
    ]).setDepth(200).setScrollFactor(0, 0, true).setScale(0.6).setAlpha(0);
    this.tweens.add({ targets: panel, scale: 1, alpha: 1, duration: 320, ease: 'Back.easeOut' });

    const over = (p: Phaser.Input.Pointer) =>
      Math.abs(p.x / RES - panel.x) < 130 && Math.abs(p.y / RES - panel.y - button.y) < 38;
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      button.setScale(over(p) ? 0.53 : 0.5);
      this.input.setDefaultCursor(over(p) ? 'pointer' : 'default');
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (over(p)) this.restart();
    });
    // A short wait, so jump mashing carried over from play does not skip the screen.
    this.time.delayedCall(450, () => { this.canRestart = true; });
    this.report(won ? 'You win! Press Enter to play again.' : 'Game over. Press Enter to try again.');
  }

  private restart() {
    if (!this.canRestart) return;
    this.canRestart = false;
    this.input.setDefaultCursor('default');
    this.scene.restart();
  }

  private press(code: string) {
    unlock();
    if (code === 'KeyM') {
      toggleMute();
      this.toast(isMuted() ? 'Sound off' : 'Sound on');
    }
    if (this.state === 'play') {
      if (isJump(code)) this.fox.pressJump();
    } else if (code === 'Enter' || code === 'Space') this.restart();
  }

  // -------------------------------------------------------------- per frame

  update(time: number, delta: number) {
    const dt = Math.min(delta, 50) / 1000;
    this.freeze -= dt;
    const frozen = this.freeze > 0;
    if (frozen !== this.physics.world.isPaused) {
      if (frozen) this.physics.pause();
      else this.physics.resume();
    }

    this.fox.draw(time, dt, frozen);
    for (const s of this.slimes) {
      if (!s.alive) continue;
      const wobble = Math.sin(time / 130 + s.min) * 0.07;
      s.img.setPosition(s.x, s.y + 2).setScale(0.5 * s.dir * (1 + wobble), 0.5 * (1 - wobble));
    }
    this.berries.forEach((b, i) => {
      if (b.taken) return;
      const y = b.y + Math.sin(time / 420 + i) * 5;
      b.img.setY(y);
      b.glow.setY(y).setScale(0.75 + Math.sin(time / 300 + i) * 0.1);
    });

    const fx = this.fox.x;
    if (this.state === 'play') {
      const dir = this.fox.mode === 'play' ? input.dir : 0;
      if (dir) this.look += (dir * LOOK_AHEAD - this.look) * (1 - Math.exp(-dt * 2.2));
      const target = Phaser.Math.Clamp(fx + this.look - VIEW_W * 0.45, 0, WORLD_W - VIEW_W);
      const cam = this.cameras.main;
      cam.scrollX += (target - cam.scrollX) * (1 - Math.exp(-dt * 11));
    }

    const left = TOTAL - this.collected;
    const near = this.state === 'play' && left > 0 && Math.abs(fx - DOOR_X) < 230;
    if (near) this.bubbleText.setText(`← ${left} more ${left === 1 ? 'berry' : 'berries'} to find`);
    this.bubble.alpha += (Number(near) - this.bubble.alpha) * (1 - Math.exp(-dt * 12));
  }

  // -------------------------------------------------------------- helpers

  private text(x: number, y: number, t: string, size: number, color: string) {
    return this.add.text(x, y, t, { fontFamily: FONT, fontSize: size + 'px', fontStyle: 'bold', color, resolution: 2 }).setOrigin(0.5);
  }
  private puff(n: number) {
    this.puffs.setParticleTint(0xe9dccf);
    this.puffs.explode(n, this.fox.x, this.fox.feet - 2);
  }
  private pop(img: Img) {
    this.tweens.killTweensOf(img);
    img.setScale(0.75);
    this.tweens.add({ targets: img, scale: 0.5, duration: 300, ease: 'Back.easeOut' });
  }
  private toast(message: string) {
    if (this.toastText) {
      this.tweens.killTweensOf(this.toastText);
      this.toastText.destroy();
    }
    const t = this.text(VIEW_W / 2, 130, message, 32, '#fff1dc').setStroke(INK, 8).setScrollFactor(0).setDepth(150).setAlpha(0);
    this.toastText = t;
    this.tweens.add({ targets: t, alpha: 1, y: 120, duration: 250, hold: 2600, yoyo: true });
  }
  private reportProgress() { this.report(`Hearts ${this.hearts}. Berries ${this.collected} of ${TOTAL}.`); }
  /** Mirrors key moments into the page for screen readers. */
  private report(message: string) {
    document.getElementById('status')!.textContent = message;
  }
}
