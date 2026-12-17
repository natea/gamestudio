import Phaser from 'phaser';
import { PlayScene } from './play';
import { RES, VIEW_H, VIEW_W } from './level';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: VIEW_W * RES,
  height: VIEW_H * RES,
  backgroundColor: '#1d1838',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 }, fps: 120 } },
  scene: [PlayScene],
});

// Only the dev server exposes the game object, for playtests.
if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
