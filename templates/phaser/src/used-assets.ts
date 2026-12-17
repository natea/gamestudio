import type { Used } from "./assets";

/** Every asset the game uses. Sizes are in game pixels, so a new picture never changes how the game plays. */
export const used = {
  player: { type: "sprite", width: 64, height: 64 },
} satisfies Record<string, Used>;
