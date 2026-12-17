import type Phaser from "phaser";
import { showLoading } from "./loading";
import { loadSound } from "./sound";

export type Used =
  { type: "image" | "sprite" | "texture"; width: number; height: number; color?: string } | { type: "music" | "sfx" | "voice" };

type Index = Record<string, { file: string | null }>;

/**
 * Loads every asset before the game starts. Afterwards a picture is a Phaser texture whose key is its id,
 * always exactly the size given in used-assets.ts. Missing pictures become labelled placeholders.
 */
export async function loadAssets(scene: Phaser.Scene, used: Record<string, Used>) {
  const response = await fetch("./assets/index.json");
  const index: Index = response.ok ? await response.json() : {};
  const loading = showLoading(Object.keys(used).length);
  await Promise.all(
    Object.entries(used).map(async ([id, asset]) =>
      loading.track(
        (async () => {
          const file = index[id]?.file;
          const url = file ? `./assets/${file}` : null;
          if (!("width" in asset)) return url ? loadSound(id, url) : undefined;
          if (scene.textures.exists(id)) return;
          const canvas = document.createElement("canvas");
          canvas.width = asset.width;
          canvas.height = asset.height;
          const picture = url ? await loadPicture(url) : null;
          if (picture) draw(canvas, picture, asset.type === "sprite");
          else placeholder(canvas, id, asset.color ?? colorOf(id), asset.type);
          scene.textures.addCanvas(id, canvas);
        })(),
      ),
    ),
  );
  loading.done();
}

async function loadPicture(url: string) {
  const image = new Image();
  // Studio previews and game sites can isolate the page. Without this, the browser then refuses to let WebGL use the picture.
  image.crossOrigin = "anonymous";
  image.src = url;
  try {
    await image.decode();
    return image;
  } catch {
    console.error(`Picture ${url} could not be loaded.`);
    return null;
  }
}

/** Sprites fit inside their box and stand on its bottom edge. Other pictures fill it. */
function draw(canvas: HTMLCanvasElement, image: HTMLImageElement, contain: boolean) {
  const pick = contain ? Math.min : Math.max;
  const scale = pick(canvas.width / image.width, canvas.height / image.height);
  const [width, height] = [image.width * scale, image.height * scale];
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (canvas.width - width) / 2, contain ? canvas.height - height : (canvas.height - height) / 2, width, height);
}

function placeholder(canvas: HTMLCanvasElement, id: string, color: string, type: string) {
  const { width, height } = canvas;
  const context = canvas.getContext("2d")!;
  context.fillStyle = color;
  if (type === "sprite") {
    context.beginPath();
    context.roundRect(2, 2, width - 4, height - 4, Math.min(width, height) / 4);
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "#0008";
    context.stroke();
    context.fillStyle = "#000b";
    context.font = `600 ${Math.max(9, Math.min(width / (id.length * 0.62), height / 3, 22))}px system-ui`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(id, width / 2, height / 2, width - 6);
  } else context.fillRect(0, 0, width, height);
}

const colorOf = (id: string) => `hsl(${[...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 7)} 60% 62%)`;
