// Spike 2: the crate as Sculta code, conditioned and textured by Hullyeah, then worn by a small paint pass.
// bun install && bun build.ts   (both tools run from npm as WASM; nothing to install globally)
//
// 1. sculta    crate.sculta            -> crate--sculta.glb           flat colors, 27 named parts
// 2. hullyeah  crate.hull              -> crate--sculta-hullyeah.glb  one UV atlas, baked AO/normal/ORM/albedo
// 3. wear      (this file)             -> crate--sculta-worn.glb      grime in crevices, mottled paint, chips
import { $ } from "bun";
import { NodeIO, type Texture } from "@gltf-transform/core";
import { decode, encode } from "fast-png";

const dir = import.meta.dir;
const time = async (label: string, run: () => Promise<unknown>) => {
  const t = performance.now();
  await run();
  console.log(`${label}: ${Math.round(performance.now() - t)} ms`);
};

await time("sculta", () =>
  $`bunx sculta-3d eval --strict --scene --out crate--sculta.glb --render crate--sculta.png crate.sculta`.cwd(dir).quiet());
await time("hullyeah", () =>
  $`bunx -p hullyeah-3d hullyeah eval --strict --load crate--sculta.glb --out crate--sculta-hullyeah.glb --render crate--hullyeah.png --albedo-map maps/albedo.png --orm-map maps/orm.png --normal-map maps/normal.png crate.hull`.cwd(dir).quiet());

// --- wear pass -------------------------------------------------------------
// Works in the atlas's UV space. Hullyeah packs charts at an even texel density (texel_cv 0),
// so noise has the same scale everywhere; it is kept low-contrast so chart seams don't show.
const hash = (x: number, y: number, s: number) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
const valueNoise = (x: number, y: number, s: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
};
const fbm = (x: number, y: number, s: number) =>
  valueNoise(x, y, s) * 0.5 + valueNoise(x * 2.1, y * 2.1, s + 1) * 0.3 + valueNoise(x * 4.3, y * 4.3, s + 2) * 0.2;

await time("wear", async () => {
  const io = new NodeIO();
  const doc = await io.read(`${dir}/crate--sculta-hullyeah.glb`);
  const mat = doc.getRoot().listMaterials().find((m) => m.getBaseColorTexture())!;
  const albedoTex = mat.getBaseColorTexture() as Texture;
  const ormTex = mat.getMetallicRoughnessTexture() as Texture;
  const albedo = decode(albedoTex.getImage()!);
  const orm = decode(ormTex.getImage()!);
  const { width: w, height: hgt } = albedo;
  const ac = albedo.channels, oc = orm.channels;
  const dirt = [0.22, 0.18, 0.14];

  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
    const ai = (y * w + x) * ac, oi = (y * orm.width + x) * oc;
    const ao = orm.data[oi]! / 255;
    const metal = orm.data[oi + 2]! / 255;
    const u = x / w * 48, v = y / hgt * 48;
    // Grime: dirt collects where light doesn't reach, broken up by noise.
    const grime = Math.min(1, Math.max(0, (1 - ao) * 2.6 * (0.6 + 0.8 * fbm(u * 0.5, v * 0.5, 7))));
    // Mottle: uneven paint and fading.
    const mottle = 0.92 + 0.16 * fbm(u, v, 3);
    // Chips: sparse spots where paint is gone and metal shows (not on the bare steel parts).
    const chip = metal < 0.6 && fbm(u * 3, v * 3, 11) > 0.78 ? 1 : 0;
    for (let c = 0; c < 3; c++) {
      let col = albedo.data[ai + c]! / 255 * mottle;
      col = col * (1 - grime * 0.85) + dirt[c]! * grime * 0.85;
      if (chip) col = 0.58 + 0.03 * c;
      albedo.data[ai + c] = Math.round(Math.min(1, col) * 255);
    }
    // Grime is rougher; chips are bare metal.
    orm.data[oi + 1] = Math.round(Math.min(1, orm.data[oi + 1]! / 255 + grime * 0.25) * 255);
    if (chip) { orm.data[oi + 1] = 120; orm.data[oi + 2] = 140; }
  }
  const albedoPng = encode(albedo);
  albedoTex.setImage(albedoPng);
  ormTex.setImage(encode(orm));
  await Bun.write(`${dir}/maps/albedo-worn.png`, albedoPng);
  await io.write(`${dir}/crate--sculta-worn.glb`, doc);
});

for (const f of ["crate--sculta.glb", "crate--sculta-hullyeah.glb", "crate--sculta-worn.glb"])
  console.log(f, `${Math.round(Bun.file(`${dir}/${f}`).size / 1024)} KB`);
