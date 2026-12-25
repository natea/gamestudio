# Design

## What 3D Builds is (2026-12-23)

- A claude.ai artifact type, in beta on Pro, Max and Ultra. Web, Desktop and mobile apps. Needs "Create and edit files" turned on.
- You describe an object, or attach a photo, sketch, STL, OBJ, 3MF or STEP. Claude builds the model, you refine it in chat or by commenting on it, and it can simulate physics and stress.
- Export is **STL** (shape only), **3MF** (shape plus colors, for printing) and **STEP** (for CAD). **No GLB, glTF or OBJ export, and no textures or PBR materials.**
- No API, Claude Code, MCP or SDK access is documented. A design also uses more of the plan's usage than a normal chat.
- It declines weapons, "including replicas, props, and scale models", and copyrighted characters.

## What that means for the studio

| Question | Answer |
| - | - |
| Can the studio call it like WanGP or Higgsfield? | No. There is no API. It can't be a `RenderProvider`. |
| Can a person use it by hand for a game? | Yes, for hard-surface props. Export 3MF, then convert to GLB (Blender or a small 3MF reader) keeping the per-part colors. No textures. |
| Does it fit game art? | Partly. It aims at printable, buildable objects: solid parts, real measurements. Crates, furniture, doors and machines fit. Characters, creatures and organic shapes fit worse, and its meshes aren't made for a triangle budget. |
| Can it make a shooter's guns? | No. Weapon props are refused by design, so a 3D shooter still needs another source for those. |
| Licensing | The help page doesn't say. Outputs fall under Anthropic's consumer or commercial terms, to be read before any game ships with them. |

## Spike: the same idea inside the studio

3D Builds rests on the models' better spatial reasoning (Opus 5.6 scores 91.4% on BenchCAD 2.1). The coding agent in the studio is the same model. So the spike asked it to do what 3D Builds does, write the shape as code, but output what a game needs.

`spike/crate.ts` builds the 3D shooter's crate (the same prompt as the Higgsfield spike) from three.js parts: 12 frame beams, 8 steel corners, 6 recessed brown panels with cross braces and bolts. `GLTFExporter` writes a GLB. `spike/viewer.html` shows it next to the four crates from the Higgsfield spike (`bun spike/serve.ts`).

![Crate comparison](spike/compare.png)

| Maker | Triangles | File | Time | Price | How it looks |
| - | - | - | - | - | - |
| **Claude, as code** | 13,464 | **392 KB** | under 1 s to run | $0 beyond the agent's own usage | Right shape, clean parts, named materials. Flat colors: no scuffs or decals. |
| WanGP TRELLIS.2 | 19,873 | 7.3 MB | 541 s GPU | $0 | Open top: not a crate. |
| Rodin Gen-2.5 Fast | 20,000 | 1.2 MB | 481 s | ≈ $0.15 | Clean, right shape. |
| Meshy 7.1 | 20,000 | 9.5 MB | 141 s | ≈ $1.92 | Best detail and wear. |
| Hunyuan 3D 3.6 | 63,572 | 7.3 MB | 511 s | ≈ $2.41 | Good, ignored the triangle limit. |

What the code path gives that a model service doesn't:

- **Exact, editable shapes.** Sizes are in metres, parts are named (`orange`, `brown`, `steel`), and a change is an edit to the code, not a new roll of the dice.
- **Game-ready by construction.** Small files, a known triangle count, a pivot on the floor, and separate meshes the game can recolor or hide.
- **No license question.** The output is code the agent wrote in the user's project.
- **Variants for free.** One script can make a crate in five sizes and three colors.

What it doesn't give: painted texture detail (wear, decals, grime) and organic shapes. Those still need an image or 3D model service, or a texture made by the picture maker and applied to the code-built shape.

## Spike 2: Sculta for the shape, Hullyeah for UVs and textures (2026-12-25)

Spike 1 wrote geometry by hand in three.js. [Sculta](https://github.com/wrong-nebula/sculta) is a modeling engine made for agents. It takes a short pipe language, checks that every part is watertight, and exports GLB. [Hullyeah](https://github.com/wrong-nebula/hullyeah), by the same authors, prepares a mesh for a game: UV atlas, baked maps, LODs and collision hulls. Both run from npm as WASM through `bunx`, so there is nothing to install.

`spike/sculta/` builds the same crate in three steps (`bun install && bun build.ts`):

1. `crate.sculta` (40 lines) → `crate--sculta.glb`. Sculta builds the frame from a cube with three through-cuts, then places the panel, brace, bolts and corners with `inst()`. Parts are named and get named materials.
2. `crate.hull` → `crate--sculta-hullyeah.glb`. `uv_pack` makes one atlas (342 charts, 45.9% coverage, no overlap, even texel density). `bake_maps` writes 1024² albedo, normal and packed ORM maps (R = AO, G = roughness, B = metal).
3. A wear pass in `build.ts` (about 40 lines, `fast-png` and `@gltf-transform/core`) → `crate--sculta-worn.glb`. It darkens and roughens crevices using the baked AO, adds noise mottling and adds paint chips.

![Sculta crates](spike/compare-sculta.png)

| Step | Time | File | Triangles | Materials |
| - | - | - | - | - |
| three.js code (spike 1) | under 1 s | 392 KB | 13,464 | 3 flat |
| **Sculta** | 0.4 s | **50 KB** | 2,496 drawn (492 unique, instanced) | 3 flat, named parts |
| **+ Hullyeah bake** | 1.6 s | 1.5 MB | 2,496 (27 meshes) | 1 baked PBR material |
| **+ wear pass** | 0.3 s | 2.2 MB | 2,496 | 1 baked PBR material |

What it showed:

- **Sculta is a better way to write models than raw three.js.** The first build was correct, from 40 lines instead of 80. It came out 8× smaller with a fifth of the triangles. Its lint found the contacts I meant (bolts in braces, panels in the frame), and `intent("seated")` marked them as intended. The four-view PNG lets the agent check the model without a browser.
- **Hullyeah's UVs and AO work.** The baked AO puts soft contact shadows where the panels meet the frame and around the bolts. Code-built models had no way to get that before.
- **The textures are what you paint into them.** `bake_maps` bakes from the mesh's own colors, so albedo starts flat. Normal maps only add detail if there is a separate high-poly mesh to bake from. Wear has to come from a pass like ours, or from a texture model that paints the atlas. Ours is crude next to Meshy: the chips look sprayed on and grime is faint on such an open shape.
- **Trade-offs of baking.** Baking puts every part on one material, so the game can't recolor the frame on its own any more. It also breaks instancing (each panel needs its own UVs). And PNG textures make the file 30 to 40 times bigger. A game would compress them to KTX2/Basis or JPEG, or bake at 512².
- **WASM quirks.** Hullyeah's WASM build can't `load()` files from inside a script. It needs `--load file.glb` and the script starts from `mesh`. Sculta only exports every part with `--scene`.
- **Licenses.** Sculta is GPL-3.0, Hullyeah is MIT/Apache-2.0. Both run as separate commands and neither license covers the models they make, so games are unaffected. Studio code should call them, not bundle Sculta's code.

### Where this leaves "model as code"

| Need | Use |
| - | - |
| Hard-surface prop, flat or stylized look | Sculta alone. Smallest file, recolorable parts. |
| Same prop, grounded and shaded | Sculta + Hullyeah bake (AO, one material). |
| Worn, detailed, "real" look | Still Meshy or Rodin, or Sculta + Hullyeah + a texture model painting the atlas (not tried). |
| Organic shapes, characters | Rodin or Meshy. |

## Recommendation

- **Don't build anything around 3D Builds itself** while it has no API and no GLB export. Mention it in the docs as a manual option for printable-style props.
- **Do try "model as code" for hard-surface props** in the three.js template, using Sculta rather than raw three.js (spike 2). Add a `models/*.sculta` folder the agent writes, built to GLBs at build time with `bunx sculta-3d`. Add an optional `.hull` step that runs `bunx hullyeah-3d` for baked AO. Add a gamedev skill that teaches the pattern: parts, metres, named materials, triangle budget, check the four-view render.
- **Keep Rodin or Meshy for organic models and detailed wear**, as the Higgsfield change recommends.

## Open questions

- Should code-built models get textures from the picture maker? Hullyeah answers the UV half: one atlas with even texel density. But a tileable texture on an atlas shows seams and random rotation at chart edges. Triplanar mapping in the game's shader, or a model that paints the atlas directly, may fit better. Not tried yet.
- Should the baked step keep per-part materials, so the game can still recolor, for example one atlas per material?
- Is a 3MF importer worth adding so people who use 3D Builds by hand can drop the file into a game?
- Do Anthropic's terms say anything specific about 3D Builds outputs in a sold game?
