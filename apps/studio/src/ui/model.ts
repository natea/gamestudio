import { AmbientLight, Box3, Color, DirectionalLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/** Shows one 3D model that can be turned by dragging. Returns a function that frees it. */
export async function showModel(canvas: HTMLCanvasElement, url: string): Promise<() => void> {
  const { scene: model } = await new GLTFLoader().loadAsync(url);
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  const scene = new Scene();
  scene.background = new Color("#3a4046");
  const light = new DirectionalLight("#fff", 2.5);
  light.position.set(2, 4, 3);
  scene.add(model, light, new AmbientLight("#fff", 1.5));
  const box = new Box3().setFromObject(model);
  const size = box.getSize(new Vector3()).length() || 1;
  const camera = new PerspectiveCamera(35, canvas.clientWidth / canvas.clientHeight, size / 100, size * 10);
  const controls = new OrbitControls(camera, canvas);
  box.getCenter(controls.target);
  camera.position.copy(controls.target).add(new Vector3(0.9, 0.6, 1.3).multiplyScalar(size));
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener("change", draw);
  controls.update();
  draw();
  return () => {
    controls.dispose();
    renderer.dispose();
  };
}
