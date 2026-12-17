import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { loadAssets, model, texture } from "./assets";
import { used } from "./used-assets";

const holder = document.querySelector<HTMLElement>("#game")!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.NeutralToneMapping;
holder.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#9fc9e8");
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;
const sun = new THREE.DirectionalLight("#fff4dd", 2);
sun.position.set(6, 10, 4);
sun.castShadow = true;
scene.add(sun);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
const held = new Set<string>();
addEventListener("keydown", (event) => held.add(event.code));
addEventListener("keyup", (event) => held.delete(event.code));
addEventListener("blur", () => held.clear());

function resize() {
  renderer.setSize(holder.clientWidth, holder.clientHeight);
  camera.aspect = holder.clientWidth / holder.clientHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

let player: THREE.Object3D | null = null;

// Game Studio's playtest reads this. Keep it working when the game changes.
Object.assign(window, {
  __studio: {
    keys: ["ArrowRight", "ArrowLeft", "ArrowUp", "Space", "Enter"],
    state: () =>
      player ? { phase: "play", player: { x: +player.position.x.toFixed(2), z: +player.position.z.toFixed(2) } } : { phase: "loading" },
  },
});

await loadAssets(used);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: texture("ground") }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
player = model("player");
scene.add(player);

const timer = new THREE.Timer();
renderer.setAnimationLoop(() => {
  timer.update();
  const step = Math.min(timer.getDelta(), 0.05) * 5;
  player!.position.x += (Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"))) * step;
  player!.position.z += (Number(held.has("ArrowDown")) - Number(held.has("ArrowUp"))) * step;
  camera.position.set(player!.position.x, 5, player!.position.z + 8);
  camera.lookAt(player!.position.x, 0.5, player!.position.z);
  renderer.render(scene, camera);
});
