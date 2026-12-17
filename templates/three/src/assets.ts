import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { showLoading } from "./loading";
import { loadSound } from "./sound";

export type Used =
  | { type: "model"; size: number; color?: string }
  | { type: "texture" | "image" | "sprite"; repeat?: number; color?: string }
  | { type: "music" | "sfx" | "voice" };

type Index = Record<string, { file: string | null }>;

const models = new Map<string, THREE.Object3D>();
const textures = new Map<string, THREE.Texture>();

/** Loads every asset before the game starts. Missing ones become plain placeholders of the same size. */
export async function loadAssets(used: Record<string, Used>) {
  const response = await fetch("./assets/index.json");
  const index: Index = response.ok ? await response.json() : {};
  const loading = showLoading(Object.keys(used).length);
  await Promise.all(
    Object.entries(used).map(async ([id, asset]) =>
      loading.track(
        (async () => {
          const file = index[id]?.file;
          const url = file ? `./assets/${file}` : null;
          if (asset.type === "model") models.set(id, (url && (await loadModel(url, asset.size))) || box(id, asset));
          else if (asset.type === "texture" || asset.type === "image" || asset.type === "sprite")
            textures.set(id, prepare((url && (await loadTexture(url))) || plain(asset.color ?? colorOf(id)), asset.repeat));
          else if (url) await loadSound(id, url);
        })(),
      ),
    ),
  );
  loading.done();
}

/** A new copy of a model. It stands on y = 0, centred, facing +z. */
export function model(id: string): THREE.Object3D {
  const found = models.get(id);
  if (!found) throw new Error(`${id} is not a model in used-assets.ts`);
  return found.clone();
}

export function texture(id: string): THREE.Texture {
  const found = textures.get(id);
  if (!found) throw new Error(`${id} is not a picture in used-assets.ts`);
  return found;
}

async function loadModel(url: string, size: number) {
  try {
    const { scene } = await new GLTFLoader().loadAsync(url);
    const bounds = new THREE.Box3().setFromObject(scene);
    const extent = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    scene.position.set(-center.x, -bounds.min.y, -center.z);
    scene.traverse((part) => {
      part.castShadow = part.receiveShadow = true;
    });
    const scaled = new THREE.Group().add(scene);
    scaled.scale.setScalar(size / Math.max(extent.x, extent.y, extent.z));
    return new THREE.Group().add(scaled);
  } catch {
    console.error(`Model ${url} could not be loaded.`);
    return null;
  }
}

async function loadTexture(url: string) {
  try {
    const loaded = await new THREE.TextureLoader().loadAsync(url);
    loaded.colorSpace = THREE.SRGBColorSpace;
    return loaded;
  } catch {
    console.error(`Picture ${url} could not be loaded.`);
    return null;
  }
}

function prepare(loaded: THREE.Texture, repeat = 1) {
  loaded.wrapS = loaded.wrapT = THREE.RepeatWrapping;
  loaded.repeat.set(repeat, repeat);
  loaded.anisotropy = 8;
  return loaded;
}

function box(id: string, asset: { size: number; color?: string }) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(asset.size, asset.size, asset.size),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(asset.color ?? colorOf(id)), roughness: 0.7 }),
  );
  mesh.position.y = asset.size / 2;
  mesh.castShadow = mesh.receiveShadow = true;
  return new THREE.Group().add(mesh);
}

function plain(color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  context.fillStyle = color;
  context.fillRect(0, 0, 64, 64);
  context.fillStyle = "#0001";
  context.fillRect(0, 0, 32, 32);
  context.fillRect(32, 32, 32, 32);
  const made = new THREE.CanvasTexture(canvas);
  made.colorSpace = THREE.SRGBColorSpace;
  return made;
}

const colorOf = (id: string) => `hsl(${[...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 7)}, 55%, 60%)`;
