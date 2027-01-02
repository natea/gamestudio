# Design

## Context

What we know, from files and logs read on 2027-01-01:

- The studio already runs the real game on the Spark, for the client test, on a virtual screen (Xvfb, 1280×720).
- There it draws on the NVIDIA chip: the log says `Skipping CPU device: llvmpipe` and `Using graphics backend Vulkan, using drivers: 1.4.312 NVIDIA 580.142`.
- In the last run of the frosty mod, the game went from `Loading Minecraft` to `joined the game` in 10 seconds (16:50:53 to 16:51:03). The whole client test took 26 seconds with Gradle.
- The Spark has NVIDIA's video encoders for H.264, HEVC and AV1.
- Selkies 2.3.2 has ARM builds. It sends a virtual screen to a browser over one port, with sound, and passes on relative mouse movement for games. Its documentation names NVENC as an encoder.
- Minecraft 26.4.1 has the start option `quickPlaySingleplayer`, which opens a world directly. Loom's game task accepts such options and a folder to run in.
- Fabric Loader 0.20.1 has `fabric.addMods` and `fabric.modsFolder`, which load mods from a folder of one's choice.
- Syncthing 1.27.2 is installed on the Spark but turned off. The user's Mac doesn't have it. That Mac already has a separate Minecraft folder for the studio, filled by a script over SSH.

Not known: how the live game feels, whether Selkies captures a Vulkan game on Xvfb fast enough, and how hot the Spark gets.

## Goals / Non-Goals

**Goals:** from "the change passed" to playing it again in well under a minute, with nothing to install on the viewing computer. Mods on other Macs without copying files by hand.

**Non-Goals:** see the proposal.

## Decisions

### 1. Both options, because they do different jobs
| | Live in the Play tab | Synced to a Mac |
|---|---|---|
| For | Trying a change | Really playing |
| After a change | Restarts by itself | Minecraft is restarted by hand |
| To install on the Mac | Nothing | Minecraft, Fabric, Syncthing |
| Picture and controls | As good as the connection | As good as the Mac |
| Worlds | One test world on the Spark | The player's own |
| Work for us | More, with an open question | Less, nothing unproven in the game |

The live game replaces the quick preview. The sync replaces the download. Recommended order: measure the live game, then build it, then the sync. If only one is wanted, the live game answers the question of quick changes, and the sync is the smaller job.

### 2. Measure before building
Task 1 runs Selkies by hand with the frosty mod and writes down: time from stop to being back in the world, frames per second, delay from key to picture, whether the view turns properly, sound, memory and highest temperature, alone and beside WanGP. Go on if the restart takes at most 30 seconds, the picture holds 30 frames per second, and the user says it is good to play. Otherwise stop part one and report.

### 3. Selkies for the picture
Alternatives:
- *noVNC.* Simple, but made for desktops: without relative mouse movement the view stops turning at the screen's edge, and it has no sound.
- *Sunshine with Moonlight.* Made for games, but it needs a program on the viewing computer and can't sit in the Play tab.
- *Our own helper mod* that sends frames and takes input inside the game. No virtual screen needed, but much more to build and repair with every Minecraft version. It stays the fallback if Selkies can't do it.

Selkies is kept to the game's own virtual screen, which has no desktop and no other window. Its clipboard, file transfer and command features are turned off.

### 4. The studio stands in front
Selkies listens only on the studio's computer. The browser reaches it through the studio, which checks the link key as for everything else and passes the connection on. Browsers only allow mouse capture and the video functions on `https` or on the same computer, so live play from another computer needs the studio's secure address. The page says so otherwise.

### 5. Run the finished file, in a folder that stays
A third Gradle task beside `testFileInGame` runs the finished mod file without the tests. Its folder is `.studio/play/`, outside the mod and its history, so the world survives changes and going back. `quickPlaySingleplayer` opens that world. The first world is flat, in Creative, with commands allowed. How it is made, by the game once or from a stored copy, is settled in task 2.1.

Before going back to an older version or taking an item out, the world is copied once, because Minecraft drops items it doesn't know.

### 6. Restart, no tricks
Minecraft registers items when it starts, so new items always need a restart. Ten seconds is acceptable. Reloading only pictures, or replacing code in a running game, would save little and add states to test. Both are left out.

### 7. One game, with limits
One live game at a time, in its own systemd unit like the tests, with a memory limit and at most 60 frames per second. It runs the same AI-written code as the tests, with the same limits. A test of a change may run beside it on its own virtual screen. The live game stops after ten minutes without input or viewer, and when the chip reaches 84 °C, where WanGP pauses.

### 8. Syncthing for the other Macs
Alternatives:
- *rsync over SSH*, as the script does now. It works for the user's own Mac. For a second person's Mac it would need a login on the Spark, which opens far more than one folder, and it only runs when somebody starts it.
- *A download by the studio's own helper.* No extra program, but one more thing of ours to install, update and keep running on every Mac.

Syncthing keeps folders equal by itself, waits for a sleeping Mac, and needs no login. The folder is send-only on the Spark and receive-only on the Mac. Each computer gets its own folder, so each can have other mods. Finding other computers over Syncthing's public servers is turned off: the address is the one on the private network, so both computers must be in the user's Tailscale network.

The studio controls its own Syncthing with its own settings folder, apart from the user's. Whether that works beside the one already installed is checked in task 4.1.

### 9. A launcher installation of its own
The synced folder is the `mods` folder of a separate installation called "Game Studio mods", as on the user's Mac today. Files replaced there while the game runs don't disturb it on a Mac, because the running game keeps the old file open. This is expected from how macOS handles files, and task 4.3 tests it.

### 10. Minecraft's license
The user needs their own copy of Minecraft, as the setup page already says. The live game is for that user only, on their private network, without signing in. Everybody with a synced mod plays on their own copy and account. We found no official text on watching one's own test game from another computer, so nothing is opened to others.

### 11. What changed while building
- **A project of the studio's own plays the file.** Decision 5 planned a third task in each mod's `build.gradle`. Instead, a small Gradle project in the studio's tools folder (`templates/play`) runs a copy of the tested file. The agent can edit, build and test the mod while it is being played, and mods made earlier need no change.
- **The first world is a stored copy** (`templates/play/world`), made once by a client test in an empty mod: flat, Creative, commands on, no creatures, weather or passing time. For a new Minecraft version it is made again the same way.
- **The player always has the same name.** Without that the development game picks a new one at each start, and the player's place and things would be lost.
- **The live game gives way at 82 °C**, not 84. The studio's own WanGP script pauses at 84, and starting a game heats the chip by several degrees.
- **The click takes the mouse.** A cover lies over the picture until the browser has given the mouse to the game, so nobody meets the view that drops to the ground. When the browser lets go of the mouse, usually through Escape, the studio sends the game an Escape, because browsers keep that key for themselves.
- **The picture has no port.** Selkies listens on a socket in a folder only the studio's user can open. The studio passes it on under an address with a secret of its own, which the page learns with the link key.
- **Selkies must get an argument.** Started without one it opens a whole desktop of its own and shows that. The first real run showed this.
- **The secure address no longer depends on speech.** A studio that has the tools for playing asks Tailscale for a certificate when it starts.
- **The world is copied only when needed:** when a file has fewer items or blocks than the one played before. The newest three copies are kept.

## Measured on 2027-01-02 (UTC), by hand with Selkies 2.3.2 and the frosty mod

- Ten restarts into the same world, from stop to `joined the game`: 13.9 to 14.7 seconds, with nothing else running. The limit is 30.
- Highest system chip temperature in those ten restarts: 73 °C. Standing in the world it is about 44 °C. The game uses 1.5 to 1.9 GB.
- Selkies encodes 1280×720 with NVENC, set to 60 frames per second. The picture and sound data reached a hidden Chrome on the Mac through an SSH tunnel.
- The first start beside a busy WanGP (chip at 75 °C) ended at 82 °C, where the trial's own guard stops it. Starting the game is the hot moment, not playing.
- WanGP's guard stopped WanGP at 88 and 89 °C that evening, once before the trial and once after it had ended.
- The game must be told to use PulseAudio (`ALSOFT_DRIVERS=pulse`), or its sound goes to the Spark's own output. The archive needs Xvfb and the sound server started for it; only the AppImage does that by itself.

- Without pointer lock the browser sends positions, not movement, and the view drops to the ground and stays there. The user met this at once. With pointer lock (Control+Shift+click, or Gaming Mode on Control+Shift+X) the view turned up, right and left in a hidden Chrome. So the Play tab must take the pointer on the first click by itself, and never show the game as playable without it.
- The live game and WanGP together reached 86 °C four minutes after WanGP started. The trial stopped itself, and WanGP's guard stopped WanGP at 88 °C a few seconds later, even with its pause set to 78 °C. They should not run side by side.

**The user's answer (task 1.3):** on 2027-01-02 the user played the trial, first met the view that stays on the ground, then turned on Gaming Mode and wrote "gaming mode works, go build it into the play tab".

Not measured yet: the frame rate a person sees, the delay from key to picture, Safari, and a whole session beside WanGP.

## Measured on 2027-01-02 (UTC), in the finished Play tab

On a test studio on the Spark with the frosty mod, played from Chrome on a Mac through an SSH tunnel:

- From Play to being in the world: 13.2 to 14.3 seconds once the picture's size was right. Stop takes 1.7 seconds.
- Three changes by the real agent while the mod was played: 117, 120 and 122 seconds from asking to playing the new version. The restarts took 13.3, 14.0 and 13.3 seconds. 21 placed lamps were still there after all three.
- Highest chip temperature during those changes, with the mod's own tests beside the game: 69 °C. WanGP was off.
- Stopping the studio in the middle of a game took 1.4 seconds, saved the world and left no program running.
- A mod with a missing class showed its reason after about ten seconds.
- Without the key every address answers 401 or 404. The only new port is Java's own, on the loopback address.

## Risks / Trade-offs

- [The picture lags or the mouse feels wrong] → Measured first, with the user's own verdict. The sync doesn't depend on it.
- [The Spark overheats beside WanGP] → WanGP's guard stopped it at 91 °C on 2027-01-01. The live game gives way first, and the measurement includes both together.
- [Selkies changes quickly] → One version is pinned with its hash, like the other tools.
- [A synced mod runs by itself on a child's Mac] → Only tested versions of chosen mods, one way, and the studio says so first. Tests show that a mod works, not that it is harmless.
- [Away from home, Tailscale may use a slow route] → The page shows the connection's delay. The download stays.

## Migration Plan

Nothing to convert, because the studio plays the tested file outside the mod. A studio with the older tools asks before it downloads the one that is missing. To roll back, turn off live play and the sync: screenshots and download work as now.

## Open Questions

- Which Macs are in the user's Tailscale network? The child's Mac must be for decision 8.
- Does the child have their own Minecraft: Java Edition account?
