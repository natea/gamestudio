# Tasks

## 1. Spike: run one real build through coop by hand

- [ ] 1.1 Install coop (Homebrew tap or the checked installer) and make sure Lima is 2.1.3 or newer; run `coop setup --profile node`. Verify: `coop list` and `limactl --version` succeed; record versions in design.md.
- [ ] 1.2 Copy Glowberry to a scratch folder, `coop up --exclude-git`, and time first `up`, a warm `coop exec -- true`, `coop push` and `coop pull --dir`. Verify: timings recorded under design.md "Spike questions" 2.
- [ ] 1.3 Inside the VM install Bun and run `bun install` and `bun run build` for Glowberry (Phaser) and Spellchess (three.js). Verify: both builds succeed in the guest; result recorded for question 4.
- [ ] 1.4 Run Claude Code headless in the VM with the studio's real command line, on the user's subscription, and find which sign-in works (OAuth token variable, credential proxy, login inside the VM). Repeat briefly for Codex, OpenCode, Gemini CLI and Grok Build. Verify: a table of agent and sign-in method, working or not, in design.md for question 3.
- [ ] 1.5 Install headless Chromium in the arm64 guest and run `playtest` on Spellchess, including WebGL. Verify: pass or fail and measured frame rate recorded for question 5, and decision 4 updated to the chosen playtest option.
- [ ] 1.6 Check `coop pull` with a hostile fixture: a symlink to `~`, a `../` path and a deleted file. Verify: behaviour recorded for question 6.
- [ ] 1.7 Bring two VMs up together and record free memory on the Mac. Verify: result recorded for question 7.
- [ ] 1.8 Write the go/no-go in design.md and post it to the user for a decision. Verify: the user's answer is recorded; stop here on no-go and archive the change as exploration only.

## 2. Sandbox runner (only after a go)

- [ ] 2.1 Add a sandbox module in `packages/agent-runner` that wraps coop: readiness check (installed, set up, tested version), `up`, `exec`, `pull`, `stop`, `destroy`. Verify: unit tests with a fake `coop` program on PATH.
- [ ] 2.2 Let `runProgram` run a command through the sandbox when asked, using the same `cleanEnv` environment, streaming lines and abort handling. Verify: test that an aborted sandboxed run stops the guest process.
- [ ] 2.3 Route each agent runner, `installPackages`, `buildGame` and the playtest through it when the sandbox is on, keeping each agent's own limits. Verify: tests that with the sandbox on no build-loop program is started with `Bun.spawn` on the host.
- [ ] 2.4 Fail closed: any sandbox error ends the run with an explanation and no host fallback. Verify: test with a fake `coop` that fails `up` and `exec`.

## 3. Checked copy back

- [ ] 3.1 Pull each run's result into a new empty staging folder and reject symlinks and paths resolving outside the game before anything else. Verify: tests with the hostile fixtures from 1.6.
- [ ] 3.2 Run the existing changed-file and protected-file checks against the staged copy and apply only an accepted result to the project, before the host checkpoint. Verify: test that a run changing a protected file in the VM leaves the host project byte-for-byte unchanged.
- [ ] 3.3 Push the project into the VM before each run with `.git` excluded, so host-side edits (attachments, new assets) reach the VM. Verify: test that a new asset added on the host is visible to the next sandboxed run.

## 4. Credentials

- [ ] 4.1 Give the VM only the chosen agent's sign-in, using the sign-in method 1.4 found for each agent, and the credential proxy for Claude Code and Codex API keys. Keep coop's GitHub setting off. Verify: test that the VM environment holds no render-host, itch.io or GitHub variable, and that a proxied agent's VM holds no raw key.

## 5. Studio

- [ ] 5.1 Add the Build sandbox setting (Off by default) and coop readiness to the studio's state, with install and setup help in Settings. Verify: UI test that an existing install shows Off and builds on the host.
- [ ] 5.2 Create a game's VM on its first sandboxed run, stop VMs after an idle period, and cap concurrent VMs. Verify: test with the fake `coop` that a second game queues when the cap is reached.
- [ ] 5.3 Add "Reset sandbox" for a game and destroy its VM when the game is deleted. Verify: tests that both call `destroy` and leave the game's files and history unchanged.

## 6. Docs and end-to-end check

- [ ] 6.1 Add a "Build sandbox" section to install.md and a note on what it protects against and what it doesn't (open egress, game code in the browser). Verify: docs reviewed against the final behaviour.
- [ ] 6.2 Make a new small game end to end with the sandbox on, from the first prompt to a passing playtest and preview. Verify: the game plays in the preview and no file outside the game folder changed on the host.
- [ ] 6.3 Run the full test suite, lint and type check. Verify: `bun test`, `bun run lint` and `bunx tsc --noEmit` pass.
