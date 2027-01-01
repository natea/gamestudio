# Design

## Context

See proposal.md for why. What was found on 2026-12-31:

**The studio today**
- Started on the Mac with `bun run studio --port 4777 --no-open --share <tailscale name>` from the development checkout. It builds its page at start and reads templates and skills from the tree.
- `--share` already binds a second listener to the computer's Tailscale address and refuses any other address. The link key is kept in `<home>/link-key`, so with a fixed port the link is stable.
- `GAMESTUDIO_HOME` chooses the settings folder (default `~/.gamestudio`). Settings hold the games folder, the render host address, the agent, the itch.io map and model choices.
- Secrets go through one `SecretStore` (`apps/studio/src/home.ts`), which is `Bun.secrets`: the macOS Keychain, or the Secret Service (libsecret) on Linux.
- `SIGTERM` stops the studio at once. A change in progress is undone at the next start ("The studio closed while it was changing the game").
- `scripts/package.ts` already builds a single program for `linux-arm64`, with templates, skills and the page inside it.
- The playtest finds Chrome by name or takes `CHROME_PATH`.
- Publishing to itch.io needs `butler` signed in, and the itch.io page editor needs a browser profile that was signed in through a visible window.
- `~/Games` is 6.0 GB across 16 games, including `node_modules` and `dist`.

**The Spark** (reached with `ssh spark`)
- Ubuntu 24.04 on arm64, 20 cores, 121 GB memory shared with the GPU, 975 GB free.
- Bun is at `~/.bun/bin`. Node and git are installed. Lingering is on, and four user services already run under systemd (`bridge.service` is the pattern to copy).
- Chromium for arm64 is under `~/.cache/ms-playwright`, as the full browser (`chromium-1234`) and as the headless shell (`chromium_headless_shell-1234`). Google Chrome has no Linux arm64 build. **Tried in task 1.2:** the full browser starts but hangs on the first page, also without the GPU and without its sandbox. The headless shell works, with its sandbox on, and runs WebGL in software (SwiftShader).
- Not installed: Claude Code or any other coding agent, `butler`, `secret-tool`. `sudo` needs a password. There is no display, though an RDP listener exists on port 3389.
- WanGP runs from `~/wangp/serve.sh` on `127.0.0.1:7860`, started by hand. Its guard stops it under 20 GB available memory or at 88 C, and it refuses to start while the `qwen4-vllm` container (the local coding model) is running.
- Port 4777 is free. Tailscale serves several other ports on this computer already.

## Goals / Non-Goals

**Goals:**
- One command from the Mac to put a commit into production.
- No lost work from a deploy, and a way back if a deploy or the whole move fails.
- The smallest set of code changes that makes the existing studio a good service. The studio stays one process with files on disk.

**Non-Goals:**
- Containers, a database, or more than one studio process.
- Access from outside Tailscale, HTTPS certificates, or accounts for different people.
- Making WanGP a self-restarting service, or changing its guard. It is noted as follow-up work.
- Continuous deployment from GitHub. Deploys stay a deliberate command.

## Decisions

### 1. A systemd user service, modelled on `bridge.service`

`~/.config/systemd/user/game-studio.service`, enabled for `default.target`, `Restart=always`, `RestartSec=5`, `StartLimitIntervalSec=0` so it never gives up. A user service can't wait for system services such as `tailscaled`, so there is no `After=` for them. Lingering is already on, so it starts at boot with nobody logged in. Logs go to the journal (`journalctl --user -u game-studio`).

It runs `~/game-studio/current/game-studio --port 4777 --no-open --share <tailscale name>` with `GAMESTUDIO_HOME=%h/.gamestudio`, `GAMESTUDIO_SECRETS=file` and `UMask=0077`. The Tailscale name and `CHROME_PATH` (the Playwright headless shell) are in `~/.config/game-studio.env`, which `scripts/install-service.sh` writes from what it finds there. That keeps one computer's name and a browser version number out of the unit and the repository.

*Why not Docker:* the coding agent, Bun, Chromium and the games all need the same files and the user's own sign-ins. A container adds mounts and a second place for credentials and buys nothing here. *Why not a system service:* `sudo` needs a password and nothing here needs root.

The Tailscale address must exist before the studio binds to it. `--share` fails today if it does not. The unit waits for it with an `ExecStartPre` loop of up to 60 seconds, and `Restart=always` covers the rest.

### 2. Production runs the packaged program, in versioned folders

`scripts/deploy.ts` on the Mac:
1. Refuses if the checkout has uncommitted changes under `apps/`, `packages/`, `templates/` or `vendor/`, or if the commit is not on `origin/main` (overridable with `--any-commit` for trying a branch).
2. Runs `bun scripts/package.ts linux-arm64`, with the commit written into the build.
3. Copies it to `~/game-studio/releases/<version>-<short sha>/` on the Spark.
4. Waits for idle (decision 3), points the `current` symlink at the new folder, restarts the service, and polls the health check for up to 60 seconds.
5. On failure, points `current` back at the previous folder, restarts, and exits with an error. On success, keeps the last five releases and deletes older ones.

*Why not a git checkout on the Spark with `bun install`:* that is how the Mac ended up running stale and uncommitted code. A packaged build is one file from one commit, and going back is a symlink.

Cross-compiling `linux-arm64` from the Mac is already what `package.ts` does. The first task verifies that the result runs on the Spark, because `Bun.secrets` and the page build have not been run there.

### 3. Idle, drain and a clean stop

- `GET /health` needs no key and returns `{ ok, version, commit, installed, idle, busy: <count>, backup: <ISO time or null>, backupLate }`. `backupLate` is the 36-hour warning. A studio that was never backed up is only late if a deploy installed it, so other people's own studios don't warn. It names no game.
- "Busy" is a game with `work` set (a change, a repair, a playtest) or an upload to itch.io in progress. Render jobs on WanGP or Higgsfield do not count: they are polled again after a restart, which the studio already does.
- `POST /api/drain` (needs the key) makes the studio refuse new changes with "The studio is about to restart. Try again in a minute." and returns when it is idle or after `seconds`, with the names of the busy games. One request can't stay open for 20 minutes, so the deploy asks again and again for its waiting time (default 20 minutes, `--wait`). A drain ends by itself 5 minutes after the last question, so a deploy that was cut off can't leave the studio refusing work. Finished assets wait for the restart too. `--force` skips the wait. If the wait runs out, the deploy calls `/api/drain/cancel` and exits without changing anything.
- At start the studio opens the games that have an asset still being made. Before this, such an asset only entered its game once someone opened the game.
- On `SIGTERM` the studio behaves as today. The safety is in the deploy command, and `systemctl --user restart` by hand stays an immediate, forced restart. `TimeoutStopSec=20`.

*Alternative considered:* make `SIGTERM` itself wait for idle. Rejected because a stop that can take 20 minutes makes the service manager and a reboot unpredictable.

### 4. Secrets in a file when there is no keychain

At start the studio tries the keychain once, by saving, reading and deleting a probe. Reading alone is not enough. **Tried on the Spark in task 1.1:** `Bun.secrets.get` answers `null` without an error, and `set` throws `Cannot create an item in a locked collection`. Without a session bus both throw at once. Nothing hangs. If the probe fails, the studio uses a file store: `<home>/secrets.json`, mode `0600`, in a home folder of mode `0700`, written by rename. Settings shows "Secrets are kept in the system keychain" or "Secrets are kept in a file only this computer's user can read".

*Why not set up gnome-keyring on the Spark:* it needs an unlocked login keyring, which a boot with nobody logged in does not have, and installing its tools needs `sudo`. *Why a plain file is acceptable:* the coding agent's own sign-in already sits in a file in the same home folder, the disk is the user's own computer, and the studio already keeps the link key this way. The file is not encrypted, and Settings says so plainly.

Once `secrets.json` exists it stays in use. Otherwise a keyring unlocked by a remote desktop login one day and locked the next would hide saved keys. The service sets `GAMESTUDIO_SECRETS=file`, so it does not depend on the probe at all.

The backup (decision 8) excludes `secrets.json` and `link-key` by name.

### 5. Coding agent on the Spark

Claude Code is installed for `natea` with its native installer and signed in once by Nate (`claude` then `/login`, opening the link on another computer). This is a step only he can do. The studio's Settings already reports "isn't installed" or "isn't signed in" for each agent, which is the check.

The local model (opencode with Qwen on port 30000) cannot be used while WanGP runs, because `serve.sh` refuses to start beside `qwen4-vllm`. That is unchanged and stays a manual choice.

### 6. Resource limits beside WanGP

The service gets `MemoryHigh=24G`, `MemoryMax=32G`, `CPUWeight=50` and `Nice=5`. Builds and playtests are bursts on CPU, while WanGP's limits are GPU heat and total memory, so the aim is to stay well clear of its 20 GB guard and to yield the CPU, not to share fairly. The numbers are first guesses. Task 6.3 measures a build and playtest during a 3D model render and adjusts them.

The studio's render host address on the Spark becomes `http://127.0.0.1:7860`, with no SSH tunnel.

### 7. The move

`scripts/migrate-to-spark.ts`, run once from the Mac, with the Mac studio stopped:
1. `rsync` each game in `~/Games/` to `spark:~/Games/`, leaving out `node_modules/`, `dist/` and `.DS_Store`. `Bourbon ROMs` is not a studio game and is left behind.
2. Copies `settings.json` with `projects` rewritten to `/home/natea/Games` and `host.address` to `http://127.0.0.1:7860`. The itch.io map and model choices are kept. `link-key`, `higgsfield-key`, `bin/`, `ui/`, `resources/` and `itch-browser/` are not copied.
3. For each game on the Spark: `bun install`, then the studio's own build and playtest, and a table of results. Native packages (esbuild, rollup) differ between macOS and Linux, which is why `node_modules` is installed again there.
4. Prints the new link for Nate. It is not written to any file or page.

Without `--go` it only lists what would be copied. It refuses while the Mac studio runs, and refuses a second move unless `--again` is given, because that would put older files over work done on the Spark. The dry run on 2026-12-31 listed 15 games, 3.2 GB.

Nothing on the Mac is deleted or changed. Going back is: stop the Spark service, start the Mac studio as before. Changes made on the Spark after the move would have to be copied back by hand, so the Mac production studio is not used again once the move is accepted.

### 8. Backups pulled by the Mac

A launchd job on the Mac runs `scripts/backup-from-spark.sh` nightly (and on wake if the time was missed): `rsync` from `spark:~/Games/` and `spark:~/.gamestudio/` into `~/Backups/game-studio/`, with hard-linked dated snapshots kept for 14 days, leaving out `node_modules/`, `dist/`, `secrets.json` and `link-key`. From the settings folder only `settings.json` is copied, so a new kind of secret there can't slip in. After a success it writes the time to `spark:~/.gamestudio/last-backup`, which the studio reads for Settings and the health check. More than 36 hours old shows as a warning.

*Why pull from the Mac:* the Spark needs no credentials for anywhere else, and the Mac is where a restored game would be wanted. *Trade-off:* a Mac that is off for days means no backups for days, which the warning makes visible. An off-site copy is an open question.

### 9. Development studio on the Mac

`bun run studio:dev` runs the studio with `GAMESTUDIO_HOME=~/.gamestudio-dev`, `GAMESTUDIO_GAMES=~/Games-dev`, port 4787 and `--label Development`. The games folder needs its own variable, because the usual one is `~/Games` whatever the settings folder is. The label shows in the header and the page title, and the header takes the warning colour. A separate home means a separate link key, settings and games folder (`~/Games-dev`), so the development studio has no path to production games. `bun run studio` keeps working as today for anyone else who clones the repository.

### 10. Documentation

`docs/run-as-a-service.md`: the unit file, the deploy command, where secrets are kept on a server, health, backups, and going back a version. `docs/install.md` links to it from "Use it from another computer".

## Risks / Trade-offs

- **Heat and memory beside WanGP** → limits in decision 6, measured in task 6.3. If a build still trips the guard, the fallback is to pause new builds while a render is running.
- **3D playtests run in software on the Spark** → the empty 3D template reaches 37 to 38 frames per second at an idle moment, and the playtest needs 30. A real 3D game, or a build beside a render, may fail for speed alone. The move's table (task 7.3) and task 6.3 show it. `PLAYTEST_MIN_FPS` can lower the limit in `game-studio.env`, or the browser could be given the GPU.
- **`Bun.secrets` may hang instead of throwing on a headless Linux** → the probe gets a 3-second limit, and `GAMESTUDIO_SECRETS=file` forces the file store.
- **The packaged build may not run on the Spark** → task 1.1 tries it before anything else is built.
- **The itch.io page editor needs a window** → it does not work on the Spark, and the Release tab says so and offers the text to copy. Uploading with `butler` can work there once Nate signs in.
- **One disk** → the Spark's games exist in one place between backups. A night's work can be lost. Checkpoints inside each game do not protect against a lost disk.
- **Everyone with the link has the coding agent's account and the Spark user's files** → unchanged from today, but the Spark holds more of value than the Mac's studio did. The link stays Tailscale-only and is given to Nate and Leif only.
- **A plain-text secrets file** → readable by anything running as `natea` on the Spark, which is a lot of projects. Stated in Settings. The Higgsfield key can spend money, so the Higgsfield plan route (no stored secret) is the better choice on the Spark.
- **WanGP still starts by hand and stays down after a guard stop** → not fixed here. The studio shows "WanGP not reachable" as it does today.

## Migration Plan

1. Code changes merged to `main` (groups 1 to 4 of the tasks). Nothing changes for the Mac studio.
2. Install the service on the Spark with an empty games folder. Nate signs Claude Code in. Make one throwaway game end to end.
3. Stop the Mac studio, run the move, check the table of builds and playtests.
4. Nate and Leif get the new link. The Mac studio is not started again for production.
5. After a week without a reason to go back, the Mac's `~/Games` can be archived. That is Nate's call and not part of this change.

Going back at any point before step 5: stop the Spark service, start the Mac studio.

## Open Questions

1. **itch.io from the Spark.** Answered in task 7.1. `butler` has an official linux-arm64 build, and 15.32.0 runs on the Spark. `butler login` works over ssh by pasting the last page's address back into the terminal (from its documentation, not tried: it needs Nate's sign-in). The page editor can't be signed in there: it needs a visible window, the headless shell has none, and the full Chromium hangs. An RDP session was not tried.
2. **Backup destination.** The design pulls to the Mac. Is a second copy somewhere else wanted (a private bucket, another disk)?
3. **Who gets the link.** Assumed: Nate and Leif, as today.
4. **The old Mac checkout.** `gamestudio` on `main` has 69 uncommitted files that duplicate merged work. Production no longer depends on it after this change, but it still needs sorting out before it can be a clean development checkout.
