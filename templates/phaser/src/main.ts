import Phaser from "phaser";
import { loadAssets } from "./assets";
import { used } from "./used-assets";

class Play extends Phaser.Scene {
  player!: Phaser.Types.Physics.Arcade.ImageWithDynamicBody;
  keys!: Record<"left" | "right" | "up" | "down", Phaser.Input.Keyboard.Key>;

  constructor() {
    super("play");
  }

  create() {
    this.player = this.physics.add.image(640, 360, "player").setCollideWorldBounds(true);
    this.keys = this.input.keyboard!.addKeys({ left: "LEFT", right: "RIGHT", up: "UP", down: "DOWN" }) as Play["keys"];
  }

  update() {
    const { left, right, up, down } = this.keys;
    this.player.setVelocity((Number(right.isDown) - Number(left.isDown)) * 320, (Number(down.isDown) - Number(up.isDown)) * 320);
  }
}

class Load extends Phaser.Scene {
  async create() {
    await loadAssets(this, used);
    this.scene.start("play");
  }
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: 1280,
  height: 720,
  backgroundColor: "#2b2840",
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: "arcade" },
  scene: [new Load("load"), Play],
});

// Game Studio's playtest reads this. Keep it working when the game changes.
Object.assign(window, {
  __studio: {
    keys: ["ArrowRight", "ArrowLeft", "ArrowUp", "Space", "Enter"],
    state() {
      // There is no scene yet while Phaser itself starts.
      const play = game.scene.getScene("play") as Play | null;
      return play?.player
        ? { phase: "play", player: { x: Math.round(play.player.x), y: Math.round(play.player.y) } }
        : { phase: "loading" };
    },
  },
});
