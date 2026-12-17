import type { Used } from "./assets";

/** Every asset the game uses. A model is scaled so its longest side is `size`, so a new model never changes how the game plays. */
export const used = {
  player: { type: "model", size: 1 },
  ground: { type: "texture", repeat: 10 },
} satisfies Record<string, Used>;
