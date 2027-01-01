# Explore animated characters

## Why

Characters in the studio's 3D games stand still. A model is a static GLB with no skeleton, and the game slides it around. This is a rule, not an accident: the agent is told "Models have no skeleton, so never ask for a rigged character" (`templates/common/CLAUDE.md`), and `unsupported()` in `packages/core/src/prompts.ts` refuses any model described as rigged or animated, because the model makers (TRELLIS.2, Rodin, Meshy as used today) return a mesh and nothing else.

A post going around ([thread](https://x.com/alucardiox/status/2138309945195970583), from [this article](https://x.com/everyonebpup/status/2137120456121409974)) lists 12 repos for rigging and animating characters with a coding agent. On 2026-12-31 each was read through the GitHub API: file trees, scripts, license files and issues, not just the README. Nothing was run. Most do not fit a studio that ships web games and has no Blender step, but four ideas are worth a short spike each:

1. **Move the parts in code.** No repo is needed. A character built from named parts with pivots can walk, idle and jump with a small animation helper. img2threejs builds objects this way, and the best written method for a walk loop is in `blender-procedural-animation-skill`.
2. **Build a rigged GLB with Blender, headless.** `EL4CTEO/blender-skills` (MIT) is the only repo with a tested path that runs without a window: Rigify, skin weights, bake, loop check, GLB export, re-import check.
3. **Put a skeleton on the models the studio already makes.** `VAST-AI-Research/UniRig` (MIT) takes a GLB and returns it rigged and skinned.
4. **Let the agent see motion.** Today the playtest reads state and takes stills. `threejs-devtools-mcp` captures frames at exact time steps, and `realistic` has a review by a second agent that never saw the request.

All four cut across how the studio works today, so this is an exploration. The spikes run outside the studio's code, and the build waits on a go or no-go for each.

## What Changes

- **Spikes first, each with its own go or no-go.** Four time-boxed spikes, described in design.md, each making the same test character do the same three moves: idle, walk, jump. Findings and the decision go into design.md.
- If a spike says go, a later part of this change (or a follow-up) would:
  - Add a **character** kind of model: one that carries named moves the game can play. The rule against rigged characters and the refusal in `unsupported()` go away for it.
  - Give the three.js template a studio-written **`src/character.ts`**: load a character, play a move by name, blend between moves, and fall back to a placeholder that still moves.
  - Add a **motion check** to the playtest: a strip of frames per move, a foot-slide measure, and a report the agent can read.
  - Teach the agent through a studio-written guide: when to use a character, the move names, and how speed and stride must match.
- Not included at any stage: a live Blender window driven over MCP, face or finger animation, cloth and hair simulation, photoreal humans, motion capture from video, and 2D sprite animation.

## Capabilities

### New Capabilities

- `animated-characters`: 3D characters that carry named moves, how a game plays them, what happens when a move or the character is missing, how motion is checked before a version is kept, and what license record a character keeps.

### Modified Capabilities

None. `openspec/specs/` is empty. Static models keep working as they do today.

## Impact

- `templates/three`: a new `src/character.ts`; `src/assets.ts` learns to return a model's clips.
- `templates/common/CLAUDE.md` and a new agent guide: the character rule changes.
- `packages/core`: `unsupported()` in `src/prompts.ts`; `src/inspect.ts` reports bones and clips in a GLB; the asset types.
- `packages/playtest`: frame strips and the foot-slide measure.
- Possible new outside programs, each run as a separate command and never bundled: Blender (GPL, optional install) and UniRig on the render host (about 6 GB of weights, NVIDIA GPU).
- Possible vendored text: a five-skill subset of `blender-skills` pinned to a tag, with its MIT license, beside `vendor/gamedev-skills`.
- The spikes themselves change no code in the studio.
