# Design

Status: **no spike has been run.** Everything below about the repos comes from reading their files through the GitHub API on 2026-12-31. Star counts are as GitHub reported them that day. Claims marked "not checked" were not confirmed from files.

## Context

What the studio has today:

- Games are web builds on three.js 0.187 (WebGLRenderer), TypeScript, Vite, Bun.
- A model is a static GLB. `src/assets.ts` in the template loads `gltf.scene` and drops `gltf.animations`.
- The game's agent may run only `bun run build`, `playtest` and `ls`, and may not load anything from the internet. So it can't run Blender or a Python tool itself. Anything like that has to be a step the studio runs, as proposed for Sculta in `explore-claude-3d`.
- The vendored `threejs-gltf-loading` skill already explains `AnimationMixer` and `SkeletonUtils.clone`. The agent knows how to play a clip. It has never been given one.
- Blender 5.2.1 LTS is installed on the development Mac. The render host is a DGX Spark (ARM64 Linux, NVIDIA GB10).

## The 12 repos

| Repo | Stars | License | What it really is | Verdict |
| - | - | - | - | - |
| [EL4CTEO/blender-skills](https://github.com/EL4CTEO/blender-skills) | 8.7k | MIT | 28 agent skills and about 45 Python tools, all run through `blender -b`. Has Rigify build with a game skeleton, weight binding, action bake with root motion, loop seam check, a GLB export preset and a re-import check. Needs Blender 5.2 LTS or 5.3. | **Spike B** |
| [img2threejs](https://github.com/img2threejs/img2threejs) | 24.4k | Apache-2.0 | An agent skill that rebuilds a picture as a TypeScript factory returning a `THREE.Group`: named parts, pivots, sockets. Its bones-and-clips route copies the rig from a reference GLB, and its own docs record "zero motion" failures. | **Idea for spike A.** Don't run its installer: it links itself into every agent folder it finds. |
| [blender-procedural-animation-skill](https://github.com/remi-kailli/blender-procedural-animation-skill) | 351 | MIT for code, media reserved | 13 skills for short rendered films. Output is MP4, with no GLB export. `locomotion-cycles.md` is the best method found for a walk loop: pose table, mirrored step, seam speed, foot-slide check. | **Reference for A and B** |
| [threejs-devtools-mcp](https://github.com/DmitriyGolub/threejs-devtools-mcp) | 173 | MIT | Inspects a live three.js page. `capture_frames` fakes the clock so frames land exactly 1/fps apart. Also reads skeletons and clips. One author, mostly written in one month. Open issue: its bridge listens on every network interface with no origin check. | **Idea for spike D.** Use the in-page helper only, or write the same 40 lines ourselves. |
| [realistic](https://github.com/Haoming9527/realistic) | 92 | MIT | A photorealism skill. Its "blind review" is a prompt pattern: a fresh sub-agent sees only anonymised stills and a neutral brief, and returns ranked faults with a check for each. Stills only. One week old. | **Pattern for spike D** |
| [Threejs-Awesome-Graphics-Agent-Skills](https://github.com/scottstts/Threejs-Awesome-Graphics-Agent-Skills) | 1.2k | MIT, with GPL parts in two skills | 31 skills, mostly WebGPU/TSL. Nothing on skeletons or character motion. `threejs-procedural-animation` has spring and smoothing patterns (its examples are rockets). One useful section on lighting a character. | **Borrow two small parts** for spike A, neither with GPL files |
| [UniRig](https://github.com/VAST-AI-Research/UniRig) (in the article, not the thread) | 3.1k | MIT, weights MIT | Mesh in, rigged and skinned GLB out. Humanoids and creatures. CUDA, 8 GB VRAM, about 6 GB of weights. Bones come out as `bone_0…n` in no fixed order. Last push June 2026; the README points to a successor. | **Spike C** |
| [kimodo](https://github.com/nv-tlabs/kimodo) | 5.0k | Apache-2.0, weights NVIDIA Open Model License | Text to motion, 10 s at 30 fps, on a fixed 77-joint skeleton. Exports BVH, no GLB. No retargeter. Its post-processing is x86 only. Needs a gated Llama 3 download. | **Only after C works**, and only if clips are the missing piece |
| [mcp-for-blender](https://github.com/ahujasid/mcp-for-blender) | 42.9k | GPL-3.0 | Controls an open Blender window over a socket. Refuses to start in background mode. Runs any Python with no authentication. Telemetry on by default. Its rigging tool sends the mesh to paid Tripo or Meshy. | **Skip.** The studio needs headless. |
| [GameRig](https://github.com/Arminando/GameRig) | 477 | GPL-2.0 | Rigify feature set for game skeletons. Rig only: no weights, clips or export. States Blender 4.5.4 and 5.0. | **Skip.** `rigify_build.py --game-skeleton` in blender-skills does the same under MIT. |
| [humanoit](https://github.com/azakhary/humanoit) | 9.3k | MIT code, Epic data | Browser editor for realistic humans. The default body is MetaHuman data under the Unreal EULA, and its own export terms mention royalties. No headless export, no low-poly target. | **Skip.** License risk for a sold web game. |
| [handcraft](https://github.com/kevintngo/handcraft) | 621 | MIT | 256 finger and wrist clips in one GLB. Only helps a body that already has 15 finger bones per hand. | **Skip.** Fingers are invisible at game distance. |
| [claude-photorealistic-materials](https://github.com/cbevss/claude-photorealistic-materials) | 13 | MIT | Blender material presets for product close-ups. One commit. | **Skip** |

Also read, from the article: [blender-game-skills](https://github.com/majidmanzarpour/blender-game-skills) (MIT, 407 stars, two commits). Not worth depending on, but its `animation-contract.json` is the right idea: a small file beside the GLB listing each clip's name, length, loop flag, speed in metres per second and event times. Spike B writes one.

Three things the survey makes clear:

- **No repo generates a walk.** In every Blender skill pack the agent writes the keyframes itself in Python. The repos supply the plumbing and the checks.
- **The thread's top three picks don't fit.** MCP for Blender needs a person's open Blender window. Procedural Animation makes films, not game assets. Only Blender Skills survives.
- **Nothing covers moving a character in three.js code.** That is the cheapest path and the studio would have to write the guide itself.

## Goals

- Find the cheapest way a generated game gets a character that idles, walks and jumps believably.
- Know what each way costs: install size, time per character, agent tokens, GPU time.
- Give the agent a way to judge motion, since it can't watch the game.

## Non-goals

- Film-quality animation, faces, fingers, cloth, hair.
- A live Blender session, or any tool that needs a person to click.
- Any service that charges per character.

## The test

Every spike makes the same thing, so they can be compared:

- **Character:** a low-poly fox standing on two legs with a scarf (the Glowberry fox), about 1 m tall, under 5,000 triangles. Spike C also tries a four-legged creature.
- **Moves:** `idle` (loops, 2 s), `walk` (loops, travels at a stated speed), `jump` (once, with a landing).
- **Scene:** one page on the three.js template: floor grid, the character walking a 4 m line, turning, jumping. Keys switch moves.
- **Measured for each spike:** wall time and agent tokens to a first working character; file size; triangles; foot slide in the walk (how far a planted foot drifts across the floor, in centimetres); whether it worked without a person fixing it by hand; and a side-by-side clip.

## Spike A: parts moved in code (no new tools)

The character is a tree of named parts, each with its pivot at the joint: hips, chest, head, upper and lower arms, upper and lower legs, feet, tail, scarf. The agent writes it as three.js code, or as Sculta parts once `explore-claude-3d` lands. A draft `character.ts` drives the pivots:

- A walk from a pose table of four key poses, mirrored for the other step, eased, with the cycle rate tied to ground speed so feet don't skate.
- Idle breathing and weight shift, look-at for the head, a spring for the tail and scarf, squash and stretch on jump and landing.

Sources: the pose-table method in `locomotion-cycles.md`, the spring and smoothing patterns in `threejs-procedural-animation`, and the part and pivot conventions from img2threejs.

Why first: it needs no install, no GPU and no license review, it works inside the agent's three allowed commands, and it works for placeholders before any art exists. Limit: joints are separate rigid parts, so it suits robots, toys, animals in a blocky style, and not a smooth-skinned human.

Time box: 1 day.

## Spike B: a rigged GLB from headless Blender

Vendor five skills from `blender-skills` at a pinned tag (core, character-rigging, animation, export-pipelines, asset-qa: about 215 KB on disk, about 30 KB of guide text). Then, with Blender 5.2.1 on the Mac:

1. The agent builds the low-poly fox in a Blender Python script.
2. `rigify_build --game-skeleton`, `bind_mesh`, `rig_check`.
3. The agent keys idle, walk and jump on the control rig. `bake_action`, `loop_check`.
4. `export_asset` to GLB, plain preset first. `check_export`. Write the clip list file.
5. Load it in the test scene and play the three clips with `AnimationMixer`.

What this must answer:

- Can an agent place a metarig's joints inside its mesh with no viewport, using only rendered stills?
- Do agent-keyed walks look acceptable, or only pass the loop check?
- Do several actions arrive in three.js as separate named clips?
- How long and how many tokens does one character take?

Where it would run if taken up: as a studio step, because the game's agent can't run Blender. Either on the user's computer when Blender is installed, or on the render host. Blender is GPL but runs as its own program, the same arrangement as Sculta.

Time box: 2 days.

## Spike C: a skeleton for models the studio already makes

Install UniRig on the render host and rig two GLBs from the studio's model maker: a two-legged character and a four-legged one. Both have to be made first, because the earlier spikes only made props. Load each in three.js and move the bones.

What this must answer:

- Does it install on ARM64 at all? It needs `bpy==4.2`, `spconv` and `flash_attn`, and ARM64 wheels were not checked. Half a day, then stop.
- Are the weights usable on TRELLIS.2 and Rodin meshes, which often have arms fused to the body?
- Can the unnamed bones be mapped to roles (hips, spine, left upper leg) from their positions, well enough for spike A's code walk to drive them? If yes, A and C combine: code-driven motion on a skinned model, with no clips needed.
- One part of UniRig's source (`src/model/michelangelo/LICENSE`) looks like GPL-3.0 text. Read it before the studio ships anything that includes UniRig rather than calls it.

Kimodo comes after, and only if C works and clips turn out to be the gap. One walk as BVH with `--no-postprocess`, played with three's `BVHLoader` on Kimodo's own skeleton first. Retargeting that to UniRig's unnamed bones is unsolved, and the terms of the model license and of Llama 3 need reading for sold games.

Time box: 1.5 days, plus half a day for Kimodo if reached. Needs the user's go-ahead: it installs software and downloads about 6 GB onto the Spark.

## Spike D: letting the agent see motion

The agent can't watch its game. The playtest gives it state and stills, and a still can't show a foot skating.

1. **Frame strip.** In the playtest's Chrome, replace the page's clock so each frame advances exactly 1/12 s, capture 12 frames of each move from the side, and join them into one picture. Try the in-page helper from `threejs-devtools-mcp` with no server, and compare with writing it ourselves. Skip its proxy and MCP server because of the open network issue.
2. **Foot slide.** The game reports each foot's world position and whether it is planted, through `window.__studio`. The check reports the worst drift per planted stretch.
3. **Fresh eyes.** A sub-agent that has not seen the request gets the strips and one neutral question: which of these look alive, and what looks wrong, frame by frame? It answers with ranked faults.

What this must answer: does the agent fix real faults from this feedback, measured by running A's and B's characters through it with a fault planted on purpose (feet skating, a pop at the loop seam, a jump with no landing)?

Time box: 1 day. Useful to every other spike, so it runs second.

## Decisions

1. **Order: A, D, B, C.** A and D need nothing installed and might be enough on their own. B and C cost installs and only run if A's blocky look is judged not good enough.
2. **Headless only.** Any tool that needs an open window or a person is out, which removes MCP for Blender and Humanoit.
3. **Outside tools run as commands and are never bundled.** Same rule as Sculta. GPL tools (Blender) can be called. Nothing GPL is vendored.
4. **One clip list format** whichever spike wins: clip name, length, loop flag, speed in metres per second, event times. The game ties its movement speed to the clip's stated speed.
5. **Fixed move names** to start: `idle`, `walk`, `run`, `jump`, `hit`, `fall`. A game asks for moves by name and a missing one falls back to `idle`.

## The bar for go

A path is taken up only if, on the test:

- The agent gets a working character with all three moves without a person fixing anything by hand, in at least 3 of 4 tries.
- Walk foot slide is under 3 cm per planted stretch.
- The character adds under 1 MB to the game and holds 60 frames a second with 20 on screen on a mid-range laptop.
- One character costs under 15 minutes of wall time.
- The user, shown the clips side by side with today's sliding model, says it is clearly better.

## Risks

- **Agent-keyed motion may look stiff** even when every check passes. Spike D's fresh-eyes review is the only guard, and it may not be enough. If so, the answer is A's simpler code-driven style rather than better tooling.
- **Fast-moving, young repos.** `blender-skills` is 11 weeks old and restructured three weeks ago. Pin a tag and vendor a subset, as with gamedev-skills.
- **Blender as a requirement** makes the studio harder to install. It would stay optional, and A must work without it.
- **Star counts prove little.** Several of these repos are days or weeks old with thousands of stars. Every claim here is from files, not popularity.

## Open questions

- Should a character be a new asset type, or a `model` with clips?
- If B and C both work, which is the default: characters modelled in Blender (clean, slower, blocky) or generated meshes rigged by UniRig (detailed, less predictable)?
- Does Meshy's own rigging and animation API, which the studio could reach through the Higgsfield path, beat both on quality for the price? Not looked at here.
- Can the same parts-and-pivots approach give Phaser games jointed 2D characters? Out of scope, but spike A will show how much carries over.
