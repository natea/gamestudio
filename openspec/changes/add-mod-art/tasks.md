# Tasks

Needs `add-minecraft-mods` in the code first. Only 5.2 to 5.4 need a picture maker. All other tests use stored pictures.

## 1. Pixel art

- [ ] 1.1 Move the PNG reading, writing and cutout from `packages/render-higgsfield/src/picture.ts` to `packages/core`. Verify: the Higgsfield tests pass unchanged.
- [ ] 1.2 Add `pixel.ts`: crop, square, shrink, hard edges, at most 12 colors, for items and solid blocks, at 16 and 32. Verify: tests check size, color count, no half-clear pixels for items, no clear pixels for blocks, the same bytes on a second run, and that a picture already at the chosen size comes out unchanged.
- [ ] 1.3 Add the readable check and the seam check. Put small copies of the six measured pictures in the tests. Verify: at 16×16 bow and katana fail, and fox, bush, hammer and orb pass. A striped tile with matching edges gives no seam warning, and one with different edges does.

## 2. Pictures in a mod

- [ ] 2.1 Add `use` (item or block, name, size) to planned assets and assets, and store the original beside the pixel version. Verify: tests refuse bad names and two pictures for one place, and web game manifests load and save unchanged.
- [ ] 2.2 Publish by project kind: mods get their files under `textures/item` and `textures/block`, with stand-ins for version 0. Watch those files. Verify: tests show the files in place, an agent's edit undone, and a picture outside the plan untouched.
- [ ] 2.3 Add the wording for item and block pictures. Verify: a test shows the text sent for a tool, another item and a block, and that web game wording is the same as before.
- [ ] 2.4 Tell the agent how to plan pictures and name them in models, in `templates/fabric/CLAUDE.md`. Say what it still can't get, and that attached files don't enter the mod by themselves. Verify: a test reads the instructions in a new mod, and a mod with a planned picture passes in the real game with its stand-in.

## 3. Making, testing and replacing

- [ ] 3.1 Add one queue that applies waiting pictures, checks the mod, and keeps or puts back. It waits for the agent and is followed by state. Verify: tests with a stand-in workshop cover pass, fail, three pictures in one run, one that arrives during a run, a stop, and a studio restart in the middle.
- [ ] 3.2 Allow the asset actions for mods: plan, make, cancel, use, upload with license, new version and remove, and add a size change. Removing a picture the mod still uses is refused. Verify: server tests cover each action, a paid maker that sends nothing before approval, and no maker at all.
- [ ] 3.3 Hold back a picture that fails the readable check until the user decides. Verify: tests cover "32×32", "new picture" and "use it anyway", and show that only "new picture" contacts the maker.

## 4. Assets tab, guide and release

- [ ] 4.1 Show the Assets tab for mods: original and pixel version side by side with sharp pixels, size, state, the two warnings, and a three by three view for blocks. Verify: UI tests, and screenshots at desktop and phone width looked at by eye.
- [ ] 4.2 Refuse a release with stand-ins, and make the disclosure from the records. Verify: release tests cover AI-made only, the user's own only, both, a stand-in left, and an older mod without records.
- [ ] 4.3 Update the Minecraft guide and `docs/make-a-game.md`: what art a mod can have, 16 or 32, own pictures, and no AI pictures for the icon or store page. Verify: the guide tests pass, and a search finds no text that still says new art is impossible.

## 5. Real use

- [ ] 5.1 Run everything together: `bun run test`, `typecheck`, `lint`, and the packaged studio on Linux arm64 with a stored picture. Verify: all pass, and a screenshot from the real game shows the picture on an item and on a block.
- [ ] 5.2 After the user agrees to the credits, have the real agent make one mod with an item, a tool and a block, with pictures from Higgsfield. Budget: at most 12 pictures, about 9 credits. Verify: screenshots from the real game, the number of pictures that failed the readable check, and the credits spent are written in design.md, and the limits in decision 7 are adjusted if needed.
- [ ] 5.3 Once WanGP runs again on the Spark, make the same three pictures with it. Verify: they pass through the same steps, WanGP is still running after the mod's test, and the highest temperature is written in design.md.
- [ ] 5.4 The user plays the mod on their own computer. Verify: they report that the item, the tool and the block look right in the hand, in the inventory and in the world.
