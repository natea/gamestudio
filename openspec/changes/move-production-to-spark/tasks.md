# Tasks

## 1. Prove the Spark can run the studio

- [ ] 1.1 Build `linux-arm64` with `bun scripts/package.ts linux-arm64`, copy it to a scratch folder on the Spark, and start it with a scratch `GAMESTUDIO_HOME` on a spare port. Verify: the page loads over Tailscale and Settings opens. Record what `Bun.secrets` does there (works, throws or hangs).
  - Partly verified: the packaged build runs on the Spark, and its page and Settings open through an ssh tunnel. Still open: loading it at the Tailscale address with `--share`, which task 5.3 does. `Bun.secrets`: `get` answers null, `set` throws (locked collection), nothing hangs.
- [x] 1.2 On the Spark, run a playtest of one template game with `CHROME_PATH` set to the Playwright Chromium. Verify: the playtest passes, including a 3D (WebGL) game.
  - Passed with the Playwright headless shell (2D 61 fps, 3D 37 fps). The full Chromium hangs there.
- [ ] 1.3 Install Claude Code for `natea` on the Spark. Nate signs in. Verify: Settings on the scratch studio shows Claude Code ready, and one new game is built and playtested there.

## 2. Secrets without a keychain

- [x] 2.1 Add a file secret store (`<home>/secrets.json`, mode 0600, written by rename) and choose it at start when the keychain probe fails or takes over 3 seconds, or when `GAMESTUDIO_SECRETS=file`. Verify: unit tests for set, get, delete, file mode, and the choice of store.
- [x] 2.2 Show where secrets are kept in Settings. Verify: browser test for both wordings.
- [x] 2.3 Verify by test that no secret appears in `/api/state`, in the studio's log output, in a game folder or in what the agent is told when the file store is in use.

## 3. Health, idle and drain

- [x] 3.1 Write the commit and build time into the packaged program and show version, commit and install time in Settings. Verify: unit test of the packaged info, browser test of Settings.
- [x] 3.2 Add `GET /health` without a key: `ok`, `version`, `commit`, `installed`, `idle`, `busy`, `backup`. Verify: test that it answers without a key, names no game or path, and that every other address still needs the key.
- [x] 3.3 Track busy work across games (changes, repairs, playtests, itch.io uploads, not render jobs). Verify: test that a change makes the studio busy and a render job alone does not.
- [x] 3.4 Add `POST /api/drain` and `/api/drain/cancel`: refuse new changes with a clear message while draining, answer when idle. Verify: tests for wait-then-idle, a new change refused while draining, and cancel.
- [x] 3.5 Verify by test that an asset job that was running when the studio stopped is picked up and enters the game after it starts again.

## 4. Development label

- [x] 4.1 Add `--label <text>`: shown in the header and the page title, header in the warning colour. Verify: browser test with and without the label.
- [x] 4.2 Add `bun run studio:dev` (`GAMESTUDIO_HOME=~/.gamestudio-dev`, port 4787, `--label Development`). Verify: it starts beside a studio on 4777, lists different games, and its link key is refused by the other.

## 5. Service and deploy

- [x] 5.1 Add `deploy/game-studio.service` (user unit: `Restart=always`, wait for the Tailscale address, `GAMESTUDIO_HOME`, `CHROME_PATH`, `TimeoutStopSec=20`, the limits from design decision 6) and `scripts/install-service.sh` that copies and enables it. Verify: `systemd-analyze --user verify` on the Spark.
- [x] 5.2 Write `scripts/deploy.ts`: refuse a dirty or unmerged checkout, package, copy to `releases/<version>-<sha>`, drain, switch `current`, restart, poll `/health`, go back on failure, keep five releases. Verify: tests against a stand-in for ssh and the studio covering dirty checkout, busy then idle, wait ran out, forced, failed health and going back.
- [ ] 5.3 First real deploy to the Spark with an empty games folder. Verify: `/health` over Tailscale shows the commit, `kill -9` of the process is followed by a running studio within 30 seconds, and the link is unchanged.
- [ ] 5.4 Restart the Spark with nobody logged in, at a time Nate agrees to. Verify: the studio answers `/health` within two minutes of the Spark being reachable.
- [ ] 5.5 Check from a computer outside the Tailscale network, or by listing the listeners on the Spark, that port 4777 is bound only to the Tailscale address and `127.0.0.1`.

## 6. Running beside WanGP

- [ ] 6.1 Point the Spark studio at `http://127.0.0.1:7860`. Verify: Settings shows WanGP ready with no SSH tunnel.
- [ ] 6.2 Make one sprite, one sound and one 3D model from the Spark studio. Verify: each enters a game.
- [ ] 6.3 Build and playtest a 3D game while WanGP makes a 3D model, recording the Spark's available memory and SoC temperature from WanGP's telemetry. Verify: the model and the build both finish and the guard does not stop WanGP. Adjust the limits in the unit if needed and record the numbers in design.md.

## 7. The move

- [x] 7.1 Find out whether `butler` runs on the Spark and whether the itch.io page editor can be signed in there. Record the answer in design.md and in the docs. If not, say in the Release screen on the Spark that publishing is done from another computer.
- [x] 7.2 Write `scripts/migrate-to-spark.ts` as in design decision 7, with a dry run that lists what would be copied. Verify: dry run against the real folders, and a test that secrets, `link-key`, `node_modules` and `dist` are never in the copy list.
- [ ] 7.3 With Nate's go-ahead, and nobody using the studio: stop the Mac studio, run the move. Verify: the table shows each game installed, built and playtested, and failures are listed by name.
- [ ] 7.4 Nate enters the Higgsfield key or connects the Higgsfield plan on the Spark, if wanted. Verify: Settings shows it ready.
- [ ] 7.5 Send the new link to Nate and to Leif's Mac. Verify: both open the studio and The Angels See All shows its conversation, checkpoints and assets.

## 8. Backups

- [x] 8.1 Write `scripts/backup-from-spark.sh` (dated hard-linked snapshots, 14 days, leaves out `node_modules`, `dist`, `secrets.json`, `link-key`, writes `last-backup` on the Spark) and a launchd job for it. Verify: two runs make two snapshots that share unchanged files, and no snapshot contains a secret.
- [x] 8.2 Show the last backup time in Settings and `/health`, with a warning after 36 hours. Verify: tests for fresh, stale and never.
- [ ] 8.3 Restore one game from a snapshot into the development studio's games folder. Verify: it opens with its history and builds.

## 9. Documentation and close

- [ ] 9.1 Write `docs/run-as-a-service.md` and link it from `docs/install.md`. Verify: a second reader can deploy, read the logs and go back a version from the page alone.
  - Written and linked. Still open: a second reader.
- [ ] 9.2 After 24 hours of production on the Spark, check the journal. Verify: no restarts that nobody asked for, and no stop of WanGP by its guard caused by a build.
