# Tasks

## 1. Test scene, outside the studio's code

- [ ] 1.1 Build the test page from design.md under `openspec/changes/explore-animated-characters/spike/`: floor grid, a 4 m walk line, keys for idle, walk and jump, and today's sliding static model as the baseline. Verify: `bun spike/serve.ts` shows the baseline and a recorded clip of it is in the folder.

## 2. Spike A: parts moved in code

- [ ] 2.1 Write the test fox as a tree of named parts with pivots at the joints, and a draft `character.ts` with the pose-table walk, idle, jump, look-at and a tail spring. Verify: all three moves play in the test page, and file size, triangles and time taken are in design.md.
- [ ] 2.2 Ask one real agent, given only the draft helper and a one-page guide, to make a different character (a robot) with the same three moves, four times. Verify: how many of the four worked with no hand fixes is in design.md. Needs the user's go-ahead, because it uses their agent account.

## 3. Spike D: letting the agent see motion

- [ ] 3.1 Frame strips: fake the page clock in headless Chrome and capture 12 evenly timed frames per move into one picture, once with the in-page helper from `threejs-devtools-mcp` and once with our own code. Verify: both strips for the spike A fox are in the folder, and design.md says which to keep and why.
- [ ] 3.2 Foot slide: report each foot's position and planted state from the page and compute the worst drift per planted stretch. Verify: the number for spike A's walk is in design.md, and a walk with the speed doubled on purpose is reported as skating.
- [ ] 3.3 Fresh-eyes review: a neutral brief for a sub-agent that sees only the strips. Plant three faults (skating feet, a pop at the loop seam, a jump with no landing) and run it. Verify: design.md records which faults it found and whether the agent then fixed them.

## 4. Spike B: a rigged GLB from headless Blender

- [ ] 4.1 Copy the five-skill subset of `blender-skills` at a pinned tag into the spike folder with its license, and read every script that will run before running it. Verify: the tag, file hashes and anything surprising are in design.md.
- [ ] 4.2 With Blender 5.2.1 in background mode: build the fox, rig it, bind it, key idle, walk and jump, bake, check the loops and export a GLB with a clip list file. Verify: the GLB plays three named clips in the test page, and time, tokens, file size and foot slide are in design.md.
- [ ] 4.3 Repeat 4.2 from a clean start three more times. Verify: how many of the four runs needed no hand fixes is in design.md, with the cause of each failure.

## 5. Spike C: a skeleton for models the studio already makes

- [ ] 5.1 Read `src/model/michelangelo/LICENSE` in UniRig and the license of its weights. Verify: design.md says what each is and what it means for calling versus bundling.
- [ ] 5.2 Install UniRig on the render host, stopping after half a day if it won't build on ARM64. Verify: design.md records the install steps or the blocker. Needs the user's go-ahead, because it installs software and downloads about 6 GB onto the Spark.
- [ ] 5.3 Make one two-legged and one four-legged character GLB with the studio's model maker (none exist yet: the earlier spikes made props), rig both, load them in the test page and bend each joint. Verify: screenshots of the bent joints and the time per model are in design.md.
- [ ] 5.4 Map the unnamed bones to roles by position and drive them with spike A's walk. Verify: design.md says whether the mapping worked on both models, with a clip of each.
- [ ] 5.5 Only if 5.4 worked and clips are the gap: read Kimodo's model license and the Llama 3 terms for sold games, then make one walk as BVH and play it on its own skeleton in three.js. Verify: the reading and the result are in design.md. Needs the user's go-ahead, because it needs their Hugging Face account for a gated download.

## 6. Decide

- [ ] 6.1 Put the measured results for every spike that ran into one table in design.md, with side-by-side clips against the baseline, and hold each against the bar. Verify: the table has a row for each spike and a column for each line of the bar.
- [ ] 6.2 Write go or no-go for each path at the top of design.md, and which path is the default. Verify: the user has confirmed it. Stop here if every path is no-go.

## 7. Character in the template, if go

- [ ] 7.1 `templates/three/src/character.ts`: load by id, play a move by name with blending, fall back to `idle`, tie playback rate to movement speed, and a placeholder figure that shows all moves. `src/assets.ts` returns a model's clips. Verify: browser tests for each move, a missing move, and no asset at all.
- [ ] 7.2 The character rule in `templates/common/CLAUDE.md`, `unsupported()` in `packages/core/src/prompts.ts`, and the clip and bone report in `packages/core/src/inspect.ts`. Verify: tests that a character request is accepted, a static model request is unchanged, and a GLB's clips are listed.
- [ ] 7.3 A studio-written guide for the agent: when to use a character, the move names, speed and stride, and reading the motion report. Verify: the guide is installed for every agent.

## 8. Motion check in the playtest, if go

- [ ] 8.1 Frame strips, foot slide and loop seam checks in `packages/playtest`, run only for games that use a character. Verify: tests with fixture games for a clean walk, skating feet, a popping loop and a missing move, and a test that a game without characters gets the same result as before.

## 9. Making characters, if B or C is go

- [ ] 9.1 The studio step that runs the chosen tool, offered only when the tool is present, with the license record for shape, skeleton and moves. Verify: tests that the step is hidden when the tool is missing, that the built-in path is used instead, and that the release check blocks a move with a non-commercial license.
- [ ] 9.2 `docs/install.md` and `docs/make-a-game.md`: the optional tool, what it adds and how to make a game with a walking character. Verify: the steps work as written on a clean machine.

## 10. Whole-flow check, if go

- [ ] 10.1 Run tests for the touched packages, `bun run typecheck` and `bun run lint`. With one real agent, make a 3D game with a walking, jumping character, export it and open it offline. Verify: the character plays every move and the motion report is clean.
