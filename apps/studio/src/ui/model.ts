import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  type Material,
  type Mesh,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// One renderer draws every model. A browser keeps only about 16 of them alive, so one each would blank the first
// previews of a long list. Each preview is a plain canvas that the drawing is copied onto.
let shared: WebGLRenderer | undefined;

/** Shows one 3D model that can be turned by dragging. Returns a function that frees it. */
export async function showModel(canvas: HTMLCanvasElement, url: string): Promise<() => void> {
  const { scene: model } = await new GLTFLoader().loadAsync(url);
  const paper = canvas.getContext("2d");
  if (!paper) throw new Error("This model can't be shown.");
  shared ??= new WebGLRenderer({ antialias: true });
  const renderer = shared;
  const scene = new Scene();
  scene.background = new Color("#d5dade");
  const light = new DirectionalLight("#fff", 2.5);
  light.position.set(2, 4, 3);
  scene.add(model, light, new AmbientLight("#fff", 1.5));
  const box = new Box3().setFromObject(model);
  const size = box.getSize(new Vector3()).length() || 1;
  const camera = new PerspectiveCamera(35, 1, size / 100, size * 10);
  const controls = new OrbitControls(camera, canvas);
  box.getCenter(controls.target);
  camera.position.copy(controls.target).add(new Vector3(0.9, 0.6, 1.3).multiplyScalar(size));
  const draw = () => {
    const wide = canvas.clientWidth;
    const tall = canvas.clientHeight;
    if (!wide || !tall) return;
    renderer.setPixelRatio(devicePixelRatio);
    renderer.setSize(wide, tall, false);
    camera.aspect = wide / tall;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const drawn = renderer.domElement;
    if (canvas.width !== drawn.width) canvas.width = drawn.width;
    if (canvas.height !== drawn.height) canvas.height = drawn.height;
    paper.drawImage(drawn, 0, 0);
  };
  controls.addEventListener("change", draw);
  controls.update();
  draw();
  return () => {
    controls.dispose();
    model.traverse((part) => {
      const mesh = part as Mesh;
      mesh.geometry?.dispose();
      for (const material of ([] as Material[]).concat(mesh.material ?? [])) {
        for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
        material.dispose();
      }
    });
  };
}
