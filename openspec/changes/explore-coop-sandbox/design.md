# Design

## Context

See proposal.md for why. What the studio does today, from the code:

- `packages/agent-runner/src/process.ts` starts every program with `Bun.spawn` in the game folder. `cleanEnv` keeps only a short list of variables plus the chosen agent's own sign-in variables, so render-host and other studio settings never reach the agent.
- Each agent runner (`claude.ts`, `codex.ts`, `opencode.ts`, `gemini.ts`, `grok.ts`) passes that agent's own limits. For example, Claude Code is limited to `Bash(bun run build)`, `Bash(playtest)`, `Bash(ls:*)` and `Skill`.
- `loop.ts` saves a git checkpoint on the host, runs the agent, runs `installPackages` and `buildGame` (`build.ts`), then the playtest, then `guardRecords`/`changedRecords` to reject runs that touched protected files, and `restoreHead` to undo a failed run.
- `packages/playtest` serves the build and drives a headless Chrome on the host.
- Asset generation goes from the studio to WanGP on the render host (the DGX Spark over Tailscale). The agent never calls WanGP itself.

None of this stops code the agent writes or installs from acting as the user. `bun install` runs package scripts, the build runs project code, and some agents only partly honour tool limits.

What coop gives us, from its docs (v0.5.x, Apache-2.0):

- On macOS Apple Silicon: a Lima VM using Virtualization.framework (`vmType: vz`), Ubuntu guest, user-mode NAT per VM. On Linux: Firecracker microVMs.
- `coop up` creates or reuses a VM for a directory and rsyncs the project into `/workspace` (copy, not mount, unless `--mount`). `coop exec -- <cmd>` runs a command inside. `coop pull --dir <new-dir>` copies back and the docs call the result untrusted. `coop push` syncs again later. `--exclude-git` leaves `.git/` out.
- Native launchers for Claude Code, Codex and Grok (`coop claude`, `coop codex`, `coop grok`), which run with bypass permissions by default.
- An optional credential proxy for Anthropic and OpenAI that keeps the raw key on the host and gives the VM a per-VM token.
- `coop stop`, `coop start`, `coop destroy`, `coop resize`, named images with profiles (`node`, `python`, ...), and `post_create` hooks.
- No egress allowlist. Lima VMs reach the internet and the host's network freely. Firecracker has an `isolated` mode with no network, which Lima lacks.
- Nothing about GPUs, which the build loop doesn't need.

The studio's Mac is Apple Silicon with `limactl` from Nix already installed. coop itself is not installed yet, and needs Lima 2.1.3 or newer.

## Goals / Non-Goals

**Goals:**
- Find out cheaply whether coop can run the studio's real build loop, before building any integration.
- If it can: contain everything the agent writes or runs in one VM per game, and let only checked changes reach the host.
- Keep today's limits (tool lists, protected-file checks, scrubbed environment) as a second layer inside the VM.

**Non-Goals:**
- Network egress control. coop doesn't offer an allowlist on Lima; we note the gap and don't build our own proxy here.
- Sandboxing the studio itself, the preview server or WanGP.
- Windows hosts, Intel Macs.
- Making the sandbox the default. That's a later decision, once it has been used for real games.

## Decisions

### 1. Spike before integration, with a written go/no-go
The tasks start with a manual run of one existing game (Glowberry) through coop, answering the questions in "Spike questions" below. The integration tasks run only if the answer is go. Alternative: build the integration straight away. Rejected because several unknowns (subscription sign-in in the VM, Chromium on arm64 Linux, time per run) could each sink the approach, and they are cheap to check by hand.

### 2. Run our own command lines through `coop exec`, not coop's agent launchers
The studio keeps building each agent's command (headless flags, tool limits, streaming JSON output) and runs it as `coop exec -- <command>`. `coop claude` and friends start interactive sessions with bypass permissions and don't cover OpenCode or Gemini CLI. Using `exec` keeps one path for all five agents and keeps today's limits as a second layer. The guest image installs the agents in a `post_create` hook.

### 3. Copy in, pull to staging, check, then apply
`coop up --exclude-git` copies the game in, without its git history, so nothing in the VM can rewrite hooks or history. After each run the studio pulls into a new empty staging folder, then:
- rejects symbolic links and any path that resolves outside the game,
- reuses the existing `changedRecords`/`guardRecords` checks against the staged copy,
- copies accepted files into the project, after which the host-side checkpoint and history work as today.

Alternative: `coop up --mount` (live virtiofs). Rejected: the VM could write host files directly, and the docs warn that git in a mount writes guest paths into the host's `.git/config`.

### 4. Everything in the build loop runs in the VM, including the playtest
`installPackages`, `buildGame` and the playtest run through the same `exec` path. The playtest needs Chromium in the guest. On Apple Silicon that's arm64 Linux Chromium, which the spike must prove works headless with WebGL (for three.js games) at a usable frame rate. Fallback if it doesn't: pull the built output to staging and playtest it on the host in Chrome with its sandbox on and a throwaway profile, because then only browser-sandboxed game code runs on the host. The spike picks one, and the tasks follow that pick.

### 5. Credentials: the agent's own sign-in only, through the proxy where possible
The VM's environment is built with `cleanEnv` exactly as today. For Claude Code and Codex with API keys, use coop's credential proxy, so the VM holds a per-VM token. For subscription sign-ins (Claude Code OAuth, Codex ChatGPT login) and for OpenCode, Gemini and Grok, the spike finds the least-privilege way to sign in inside the guest, such as a token in an environment variable or a one-time login stored in the VM. coop's GitHub setting stays `off`.

### 6. One VM per game, stopped when idle
Each game folder is one coop instance. VMs stop after a quiet period and start again on the next run. A small cap limits how many run at once, given about 4 GiB of RAM each. Deleting a game, or "Reset sandbox", runs `coop destroy` for it.

### 7. Fail closed
With the sandbox on, any coop error stops the run with an explanation. No code path falls back to `Bun.spawn` on the host for sandboxed work.

## Spike questions

The spike answers these and records the results here before integration starts:

1. Does `coop setup` and `coop up` work with the installed Lima version, or does Lima need upgrading?
2. How long do the first `coop up` of a game, a warm `coop exec`, a push and a pull each take? Is a full loop iteration within about 30 seconds of the host's time?
3. Can Claude Code run headless (`claude -p` with stream-json) inside the VM on the user's subscription? Which sign-in works: OAuth token variable, credential proxy, or a login inside the VM? Same question for Codex, OpenCode, Gemini CLI and Grok Build.
4. Do `bun install` and `bun run build` for a Phaser game and a three.js game work in the guest?
5. Does headless Chromium in the arm64 guest run the playtest, including WebGL, at the playtest's minimum frame rate?
6. Does `coop pull` keep file modes and refuse links pointing outside? What does it do with deleted files?
7. With two VMs up, how much memory is left for the studio and the rest of the Mac?

Go if 1, 3 (at least Claude Code), 4 and 6 work and 2 is acceptable. Question 5 decides between the two playtest options in decision 4.

## Risks / Trade-offs

- [coop is young (v0.5.x) and its CLI may change] → Wrap it in one module with a tested version, like `tested` for each agent, and check the version on startup.
- [Open egress: a bad package can still send the game's source or the agent's token over the internet] → Out of scope here. The proxy limits the raw key. Document the gap, and keep in mind Firecracker's isolated mode on Linux for later.
- [Slower runs, more RAM and disk] → Off by default; VMs reused and stopped when idle; cap on concurrent VMs.
- [Subscription sign-ins may not work in a VM, or may need a login per VM] → The spike checks this. If only API keys work, the setting says so for each agent.
- [The built game still runs in the user's browser for preview] → Unchanged from today. The preview already runs on its own isolated origin. The sandbox protects the host from build-time code, not from game code in the browser.
- [Host-side checks on pulled files have to be right] → Reject links and outside paths before any other check, and test that with hostile fixtures.

## Migration Plan

No migration. The setting defaults to Off, so existing installs are unchanged. Turning it off again returns to host builds; any VMs can be destroyed from Settings. Rollback is removing the setting.

## Open Questions

- Should a future change make the sandbox the default once it has built a few games? Decide after real use.
- Should the studio ship its own coop image with Bun, the agents and Chromium preinstalled, or install them in `post_create` on each new VM? The spike's timings will show whether it matters.
