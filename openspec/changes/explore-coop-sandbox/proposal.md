# Proposal

## Why

The studio runs a coding agent on the user's own computer, in permission-bypass or near-bypass mode, and then runs whatever it wrote: `bun install` (with package install scripts), `bun run build`, and a headless Chrome playtest. A bad package, a prompt injected through a skill or an attachment, or an agent that goes off track can read or change anything the user can. The studio's current limits (a scrubbed environment, allowed-tool lists, and checking protected files after each run) narrow what the agent is told it may do, but they don't contain what the code it runs can do. [coop](https://github.com/trailofbits/coop) from Trail of Bits runs coding agents in throwaway VMs (Lima with Apple's Virtualization.framework on macOS, Firecracker on Linux). It could give each game its own VM, so a bad run damages that VM and nothing else.

This is an exploration. The first step is a time-boxed spike that answers whether coop fits the studio's loop at all. Building the full integration waits on that answer.

## What Changes

- **Spike first, with a go/no-go.** Run one real game build through coop by hand on the studio's Mac (Apple Silicon, Lima). Measure the cost of setting up and running it. Check each coding agent, the build, the playtest and the copy back. Write the findings into this change's design and decide whether to continue.
- If the spike says go:
  - Settings gets a **Build sandbox** choice: **Off** (today's behaviour, the default) or **coop VM**. It shows whether coop and Lima are installed and set up, and how to fix it if not.
  - With the sandbox on, each game gets its own coop VM. The coding agent, `bun install`, `bun run build` and the playtest all run inside it. The studio itself, the preview server and WanGP asset generation stay on the host.
  - The game's files go into the VM as a copy, not a live mount. After each run the studio pulls the VM's copy into a staging folder, runs its existing protected-file and changed-file checks there, and only then copies accepted changes into the project. A rejected run changes nothing on the host.
  - No host secrets go into the VM except the chosen agent's own sign-in. Where coop's credential proxy supports the agent (Claude Code, Codex), the raw API key stays on the host. Render-host, itch.io and GitHub credentials never enter the VM.
  - If the sandbox is on but the VM can't start, the run fails with a clear message. The studio never quietly falls back to running on the host.
  - Deleting a game, or asking to reset its sandbox, destroys its VM.
- Docs: install.md gets an optional "Build sandbox" section; a short note on what the sandbox does and doesn't protect against.

## Capabilities

### New Capabilities
- `build-sandbox`: running a game's coding agent, package install, build and playtest inside an isolated VM per game, moving files in and out through checked copies, keeping host secrets out, and failing closed when the sandbox is unavailable.

### Modified Capabilities
None. `openspec/specs/` is still empty because the bootstrap, agent-choice and chat-attachments changes aren't archived. Their requirements ("Isolated preview", "Same limits for every agent", "Protected files are checked after every run") keep holding with the sandbox on; this change adds to them rather than changing them.

## Impact

- `packages/agent-runner`: `runProgram` gains a way to run a command inside a game's VM (`coop exec`) instead of on the host. Each agent runner, `installPackages`, `buildGame` and the playtest call go through it when the sandbox is on.
- `packages/core`: copy the project in (`coop push`) and out (`coop pull` into staging), and run the existing changed-file and protected-file checks against the staged copy before accepting it.
- `packages/playtest`: the playtest must run inside the VM, which needs Chromium in the guest image (arm64 Linux on Apple Silicon).
- `apps/studio`: the setting, coop readiness in the studio's state, Settings and first-run copy, a per-game "Reset sandbox" action, and destroying a game's VM when the game is deleted.
- New optional host dependency: coop (Apache-2.0) and Lima 2.1.3 or newer on macOS Apple Silicon, or KVM on Linux. With the sandbox off, nothing new is needed.
- Cost: each game's VM uses roughly 2 vCPUs, 4 GiB RAM and 8+ GiB disk by default, plus a slower first run while the VM is created.
