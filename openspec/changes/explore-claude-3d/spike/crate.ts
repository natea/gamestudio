// The 3D shooter's crate, written as code by the coding agent (no 3D model service).
// This is the 3D Builds idea done in the studio: Claude reasons about the shape and
// writes geometry, and three.js exports a GLB the game loads like any other.
// bun openspec/changes/explore-claude-3d/spike/crate.ts
import * as THREE from "/Users/backlit/Games/make-a-3d-first-person-game/node_modules/three/build/three.module.js";
import { RoundedBoxGeometry } from "/Users/backlit/Games/make-a-3d-first-person-game/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GLTFExporter } from "/Users/backlit/Games/make-a-3d-first-person-game/node_modules/three/examples/jsm/exporters/GLTFExporter.js";
import { mergeGeometries, mergeVertices } from "/Users/backlit/Games/make-a-3d-first-person-game/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js";

// GLTFExporter reads Blobs with FileReader, which Bun lacks.
(globalThis as any).FileReader ??= class {
  result: unknown; onloadend?: () => void;
  readAsArrayBuffer(b: Blob) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); }
  readAsDataURL(b: Blob) { b.arrayBuffer().then((r) => { this.result = `data:${b.type || "application/octet-stream"};base64,${Buffer.from(r).toString("base64")}`; this.onloadend?.(); }); }
};

const orange = new THREE.MeshStandardMaterial({ name: "painted-orange", color: 0xe8701e, metalness: 0.35, roughness: 0.55 });
const brown = new THREE.MeshStandardMaterial({ name: "panel-brown", color: 0x5a3720, metalness: 0.2, roughness: 0.7 });
const steel = new THREE.MeshStandardMaterial({ name: "corner-steel", color: 0x9a9184, metalness: 0.8, roughness: 0.35 });

const parts: Record<string, THREE.BufferGeometry[]> = { orange: [], brown: [], steel: [] };
const add = (key: string, g: THREE.BufferGeometry, x: number, y: number, z: number) => {
  g.translate(x, y, z);
  parts[key]!.push(g.index ? g.toNonIndexed() : g);
};

const S = 1; // 1 m crate
const h = S / 2;
const beam = 0.14; // frame thickness
const inset = 0.05; // how far panels sit below the frame

// 12 frame beams along the cube's edges.
for (const axis of [0, 1, 2]) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const size = [beam, beam, beam]; size[axis] = S - beam;
    const pos = [0, 0, 0];
    const others = [0, 1, 2].filter((i) => i !== axis);
    pos[others[0]!] = a * (h - beam / 2); pos[others[1]!] = b * (h - beam / 2);
    add("orange", new RoundedBoxGeometry(size[0]!, size[1]!, size[2]!, 2, 0.025), pos[0]!, pos[1]!, pos[2]!);
  }
}
// 8 reinforced corners, a little proud of the frame.
const corner = beam * 1.25;
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1])
  add("steel", new RoundedBoxGeometry(corner, corner, corner, 3, 0.05), x * (h - corner / 2 + 0.01), y * (h - corner / 2 + 0.01), z * (h - corner / 2 + 0.01));
// 6 recessed brown panels, each with a raised orange cross brace and four bolts.
const panel = S - beam * 2 + 0.02;
for (const axis of [0, 1, 2]) for (const side of [-1, 1]) {
  const at = (u: number, v: number, depth: number) => {
    const p = [0, 0, 0]; const o = [0, 1, 2].filter((i) => i !== axis);
    p[axis] = side * depth; p[o[0]!] = u; p[o[1]!] = v; return p as [number, number, number];
  };
  const box = (w: number, t: number, d: number, rot = 0) => {
    const g = new RoundedBoxGeometry(w, d, t, 2, Math.min(t, d) * 0.4);
    if (rot) g.rotateZ(rot);
    if (axis === 0) g.rotateY(Math.PI / 2); else if (axis === 1) g.rotateX(Math.PI / 2);
    return g;
  };
  add("brown", box(panel, 0.04, panel), ...at(0, 0, h - inset - 0.02));
  if (axis !== 1) for (const r of [Math.PI / 4, -Math.PI / 4]) // diagonal braces on the sides
    add("orange", box(panel * Math.SQRT2 * 0.92, 0.03, 0.09, r), ...at(0, 0, h - inset + 0.015));
  for (const u of [-1, 1]) for (const v of [-1, 1]) {
    const bolt = new THREE.CylinderGeometry(0.018, 0.018, 0.02, 10);
    if (axis === 0) bolt.rotateZ(Math.PI / 2); else if (axis === 2) bolt.rotateX(Math.PI / 2);
    add("steel", bolt, ...at(u * (panel / 2 - 0.05), v * (panel / 2 - 0.05), h - inset + 0.005));
  }
}

const scene = new THREE.Scene();
const group = new THREE.Group(); group.name = "crate"; scene.add(group);
for (const [key, mat] of [["orange", orange], ["brown", brown], ["steel", steel]] as const) {
  const mesh = new THREE.Mesh(mergeVertices(mergeGeometries(parts[key]!)), mat); mesh.name = key; group.add(mesh);
}
group.position.y = h; // sits on the floor

const glb = await new GLTFExporter().parseAsync(scene, { binary: true }) as ArrayBuffer;
const file = `${import.meta.dir}/crate--claude-code.glb`;
await Bun.write(file, glb);
let tris = 0; group.traverse((o: any) => { if (o.isMesh) tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
console.log(JSON.stringify({ file, bytes: glb.byteLength, triangles: tris }));
