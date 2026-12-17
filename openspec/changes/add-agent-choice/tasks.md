# Tasks

## 1. Shared runner pieces

- [ ] 1.1 Add an agent registry in `packages/agent-runner` with each agent's id, name, order, install link, sign-in help and allowed environment variables
- [ ] 1.2 Move `describe()` and the event and result handling Claude Code uses into shared code, so every adapter reports the same plain-words steps
- [ ] 1.3 Make the "not ready" message name the chosen agent's fix and list the other supported agents

## 2. Adapters

- [ ] 2.1 Codex adapter: `codex exec --json --sandbox workspace-write`, resume by session id, readiness from `codex login status`
- [ ] 2.2 OpenCode adapter: `opencode run --format json` with a generated permission config that allows only the build, playtest and file edits; resume with `--session`
- [ ] 2.3 Gemini CLI adapter: `gemini -p --output-format stream-json --approval-mode auto_edit` with allowed tools for the build and playtest; resume with `--resume`
- [ ] 2.4 Grok Build adapter: `grok -p --output-format streaming-json --permission-mode dontAsk` with `--allow` rules; confirm whether it resumes by id, and if not, start each request with the conversation summary
- [ ] 2.5 Record one normal, refused, protected-file and error stream for each agent, and add contract tests that replay them through a fake program
- [ ] 2.6 Add a live smoke test for each agent, run only when `STUDIO_LIVE_AGENT` names it

## 3. Guidance and limits in each project

- [ ] 3.1 Write `AGENTS.md` and `GEMINI.md` from the project's `CLAUDE.md` when a project is created or opened, and git-ignore them
- [ ] 3.2 Copy the skills pack to `.agents/skills` as well as `.claude/skills`, and add the skill list to instructions for agents without skills support
- [ ] 3.3 Reword the template's "Load the router skill first" line so it works for agents that read skills as files
- [ ] 3.4 After each run, list the changed files and fail the run when a protected file changed, with the file named in the conversation
- [ ] 3.5 Test that the WanGP password and other agents' variables never reach an agent's environment

## 4. Studio

- [ ] 4.1 Add `agent` to the saved settings, read a missing value as `claude`, and pick the first ready agent on a new install
- [ ] 4.2 Build the runner for the chosen agent, and rebuild it when the setting changes
- [ ] 4.3 Store the agent id with each game's session; start a new conversation and add a note when the chosen agent differs
- [ ] 4.4 Report each agent's readiness in the studio state, checked in parallel with a time limit
- [ ] 4.5 Settings: a Coding agent choice with each agent's status, version and fix
- [ ] 4.6 First-run screen: offer every supported agent, not only Claude Code
- [ ] 4.7 Browser test: switch agents in Settings, make a change with a scripted second agent, and see the switch note and an unchanged History

## 5. Docs

- [ ] 5.1 install.md: the supported agents, how to install and sign in to each, and that the agent runs commands in the game's folder
- [ ] 5.2 make-a-game.md and the README: say the coding agent is a choice, and that Claude Code is the most tested
- [ ] 5.3 Run the whole test suite and validate this change with `openspec validate add-agent-choice --strict`
