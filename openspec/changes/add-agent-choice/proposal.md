# Proposal

## Why

Game Studio only builds games with Claude Code. People who already pay for another coding agent, or who prefer one, can't use the studio without a second subscription. The first design planned "a second adapter once the first is stable" (bootstrap design, decision 3). Claude Code has now built two games end to end, so the runner is stable enough to add more.

## What Changes

- Settings gets a **Coding agent** choice: Claude Code, Codex, OpenCode, Gemini CLI or Grok Build. Each choice shows whether that agent is installed and signed in, and how to fix it if not.
- The chosen agent builds and changes every game. It runs headless in the game's folder, on the user's own account, with the same limits Claude Code has today. It may run `bun run build` and `playtest`, edit only the game's own files, never use git, and never touch the files the studio writes.
- The studio checks those limits itself after each run, whichever agent it used. A run that changed a protected file fails and is undone, the same as a failed playtest. Agents whose own permission settings can't express every limit are still safe.
- Every agent gets the same guidance. The project instructions in `CLAUDE.md` are also written to the file each agent reads (`AGENTS.md`, `GEMINI.md`). The awesome-gamedev-agent-skills pack goes where each agent looks for skills, or is listed in its instructions when it has no skills folder.
- Changing the agent in the middle of a game starts a new conversation for that game. Every earlier version stays in History.
- The "no agent found" message names every supported agent, not just Claude Code.
- Existing installs keep Claude Code. A new install picks the first agent that is ready, in the order listed.
- Grok Build is xAI's own agent. It was never Cursor. Cursor's CLI (`cursor-agent`) is not in this change; see the open question in design.md.

## Capabilities

### New Capabilities
- `coding-agents`: choosing the coding agent that builds games, detecting whether each supported agent is ready, and running every agent with the same guidance, limits and checks.

### Modified Capabilities
None. The bootstrap change's `game-building` requirement "Missing coding agent is explained" already speaks of "a supported coding agent", and that change is not archived yet, so `openspec/specs/` has nothing to modify.

## Impact

- `packages/agent-runner`: one runner for each agent next to `claude.ts`, a shared event and result format, and a list of supported agents with their install and sign-in help.
- `packages/core`: write each agent's instruction file and skills folder when a project is created or opened; keep the studio's own files out of each agent's reach; check the changed files after every run.
- `apps/studio`: a setting for the agent, per-agent readiness in the studio's state, the Settings and first-run screens, and starting a new conversation when the agent changes.
- `templates/common`: the shared instructions file stays the single source; copies for other agents are generated, not edited by hand.
- Docs: install.md and make-a-game.md list the supported agents and how to sign in to each.
- No new runtime dependencies. Each agent is a program the user installs and signs in to.
