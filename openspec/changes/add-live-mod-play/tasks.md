# Tasks

Part one is 1 to 3. Part two is 4. They can land separately. Nothing in 2 or 3 starts before 1.3 says go.

## 1. Measure the live game by hand

- [ ] 1.1 Run Selkies 2.3.2 on the Spark on a virtual screen with the frosty mod, listening only on that computer and reached by an SSH tunnel. Verify: the game shows in Chrome and Safari on a Mac, the view turns freely, and sound plays.
- [ ] 1.2 Measure ten restarts into the same world, frames per second, delay from key to picture, memory and highest temperature, alone and while WanGP makes a picture. Verify: the numbers are in design.md.
- [x] 1.3 The user plays for a few minutes and decides. Verify: their answer and the limits in decision 2 are in design.md. If it is a no, stop part one here.

## 2. Run the live game

- [x] 2.1 Add the project that plays the tested file, the folder that stays, and the first world. Verify: a real run starts in the world twice, and a block placed in the first run is there in the second.
- [x] 2.2 Start, stop and replace the game: save the world, keep the old version until the new one passed, one game at a time, ten idle minutes, memory and heat limits. Verify: tests with a stand-in game cover each, and a studio restart leaves no game running.
- [x] 2.3 Download Selkies with the other tools, with its hash and license in the notices. Verify: a wrong file is refused, and a studio with the older tools asks before adding it.
- [x] 2.4 Report a crash or a failed start with the reason from the log, and hand it to the agent when the user asks. Verify: a mod made to crash shows its reason.

## 3. The Play tab

- [x] 3.1 Pass the live picture and input through the studio, with the link key. Verify: a request without the key gets nothing, and no new port is open to the network.
- [x] 3.2 Show the game in the Play tab: Play, Stop, Fresh world, the key that frees the mouse, and the states starting, restarting, stopped and failed. Keep screenshots and download. Verify: UI tests and screenshots at desktop and phone width.
- [x] 3.3 Update the Minecraft guide and `docs/make-a-game.md`. Verify: the guide tests pass.
- [x] 3.4 On the Spark, change a mod three times while playing it. Verify: the time from "passed" to being back in the world is written down for each.

## 4. Sync to other computers

- [ ] 4.1 Run a Syncthing for the studio with its own settings, a folder for each computer, send-only, without public servers. Verify: a test with two local copies shows a file arriving, and a change on the receiving side not coming back.
- [ ] 4.2 In Settings, add and remove a computer and choose its mods, with the notice and the warning. Publish only tested versions as whole files, one for each mod, with Fabric API. Verify: tests cover choose, update, failed change, turn off and a sleeping computer.
- [ ] 4.3 Write the setup steps for a Mac: Minecraft, Fabric, Syncthing and the separate installation. Verify: the user's Mac gets a changed mod without copying a file, also while Minecraft runs there, and its other mods are unchanged.
- [ ] 4.4 The same on the second Mac, by the person who plays there. Verify: they report that a changed mod arrived and works after a restart.

## 5. Everything together

- [x] 5.1 Run `bun run test`, `typecheck`, `lint` and the packaged studio on Linux arm64. Verify: all pass.
