# Design

## Context

`packages/agent-runner` has one adapter, `ClaudeRunner`, behind the `AgentRunner` interface (`detect`, `run`). It runs `claude -p` with `stream-json` output and enforces the limits with Claude Code's own flags: `--permission-mode acceptEdits`, an allow-list of `bun run build`, `playtest` and `ls`, and a deny-list of the studio's files and `git`. The environment is cleaned to the agent's own sign-in variables and a `PATH` that starts with the studio's `bun` and `playtest` commands. `installSkills` copies the pinned skills to `.claude/skills`, and the template ships one instructions file, `CLAUDE.md`. `OpenProject` keeps one `session` id per game and passes it back for `--resume`.

What each agent offers headless (from each vendor's docs, December 2026; check against the installed version during the work):

| Agent | Headless run | Events | Resume | Limits it can express |
| --- | --- | --- | --- | --- |
| Claude Code | `claude -p` | `--output-format stream-json` | `--resume <id>` | allow and deny lists per tool and path |
| Codex | `codex exec` | `--json` (JSON Lines) | `codex exec resume <id>` | `--sandbox workspace-write` (no network); no per-path deny |
| OpenCode | `opencode run` | `--format json` | `--session <id>` | `opencode.json` permission rules per tool and command |
| Gemini CLI | `gemini -p` | `--output-format stream-json` | `--resume <id>` | `--approval-mode auto_edit` with a `--policy` file (`--allowed-tools` is deprecated in 0.47) |
| Grok Build | `grok-build agent -p` (Cursor's agent CLI under Grok Build's name) | `--output-format stream-json` | `--resume <session_id>` (verified) | `--trust` with the project's `.cursor/cli.json` allow and deny rules (verified) |

## Goals / Non-Goals

**Goals:**
- One adapter for each agent, all producing the same `AgentEvent` and `AgentResult`, so `runRequest`, repairs and checkpoints stay unchanged.
- Limits that hold even when an agent can't express them, enforced by the studio after the run.
- The same instructions and skills for every agent, written from one source.

**Non-Goals:**
- Choosing the model inside an agent. Each agent uses its own default or the user's own config.
- Running two agents on one request, or a different agent for each game.
- Agents that need an API key the studio would store. Each agent signs in with its own tool.
- A separate Cursor choice. Grok Build here is Cursor's agent CLI, so it is covered.

## Decisions

### 1. One adapter per agent behind the existing interface

Each adapter owns its command line, its event parser and its readiness check, and maps its tool calls to the existing plain-words `describe()` ("Reading", "Writing", "Playing the game to test it"). A registry lists the agents in order with their name, install link and sign-in help, which the settings screen and the "not ready" message use.

- *Alternative: drive every agent through ACP (Agent Client Protocol).* Gemini CLI, OpenCode and Grok Build speak it, which would give one parser. Claude Code and Codex need extra bridges for it, and their headless JSON is better documented. ACP can replace individual adapters later without changing the interface.

### 2. The studio checks protected files after every run

After the agent exits, and before the build and playtest, the studio lists the files changed since the run began (`git status` against the last checkpoint). If any of `studio.json`, `assets/manifest.json`, `assets/versions/**`, `public/assets/**`, `.studio/**`, an agent instructions or skills folder, or `.git` changed, the run fails like a failed playtest: the attempt is discarded and the problem is shown. Each adapter still passes its agent's own limits as tightly as that agent allows, so most refusals happen while it works.

As built: the check compares the contents of those files (several are git-ignored) and notes whether HEAD moved. `.studio/**` is left out of the check, because the studio writes its own records there while an agent works; the agents' own limits still refuse it.

- *Alternative: trust each agent's own permission settings.* Codex has no per-path deny, and Gemini CLI's rules differ between versions. One check in the studio covers all of them and is easy to test.
- *Alternative: make the protected files read-only on disk during a run.* That breaks on Windows and on agents that rewrite through temp files. It could come later as an extra layer.

### 3. Instructions and skills from one source

`templates/common/CLAUDE.md` stays the single source. When a project is created or opened, the studio writes the same text to `AGENTS.md` (Codex, OpenCode and Grok Build) and `GEMINI.md` (Gemini CLI). These copies are generated and git-ignored like `.claude/`. The skills pack is copied to `.claude/skills` and to `.agents/skills`, the shared folder the other agents read. An agent without skills support gets a short list in its instructions naming each skill's folder, so it can read them on demand. The "Load the router skill first" line is phrased so it works both ways.

- *Alternative: one hand-written file per agent.* The files would drift apart, and the bootstrap work showed how much the wording matters.

### 4. One session per game per agent

`conversation.json` stores the agent's id next to its session id. When the chosen agent differs from the stored one, the next request starts without a session and the studio adds a line to the conversation saying so. Going back in History already clears the session and stays as it is.

### 5. Environment per agent

Each adapter lists the variables its agent needs: Claude Code keeps the current list. Codex gets `OPENAI_*` and `CODEX_HOME`, OpenCode gets `OPENCODE_*` and its config folder, Gemini CLI gets `GEMINI_*`, `GOOGLE_*` and `GOOGLE_APPLICATION_CREDENTIALS`, and Grok Build gets `XAI_*`. `cleanEnv` drops the rest, as it does today. A test checks that the WanGP password and the other agents' variables never reach a run.

### 6. Readiness check without a run

`detect()` runs the agent's `--version` and the cheapest status command it has (such as `codex login status`). When an agent has no status command, the adapter checks for its credentials file or key variable, and a sign-in problem found during the first real run is reported with the same help text. Settings checks all five in parallel when it opens, with a 20-second limit each.

### 7. Contract tests with recorded output

Each adapter is tested against a small fake program that replays a recorded event stream from that agent: a normal run, a refused command, a run that edits a protected file, and an error. A live test for each agent runs only when `STUDIO_LIVE_AGENT=<id>` is set, the same way the WanGP live test works today.

### 8. Models and the user's own server

Every agent takes `--model`, so a name is passed on as typed. Only OpenCode gets a server setting, because it accepts any OpenAI-style provider through the config file the studio already writes. The provider is always called `studio/chosen`, so model names with slashes or colons need no escaping, and the key travels in an environment variable instead of the file.

Claude Code, Codex and OpenCode can list the account's models without a request: Claude Code in its answer to the `initialize` message its SDK opens with, Codex in `codex debug models`, OpenCode in `opencode models`. The first two are not documented for other programs, so a list that can't be read counts as no list, and the field for a name is always there. Settings asks each time it opens, because an agent's update can add models.

OpenCode 2 hands runs to a background service that doesn't read the caller's `OPENCODE_CONFIG`. The studio's permission rules were therefore not applied either. Every run now uses `--standalone`.

On this machine the user's own skills, plugins and instructions made the system prompt 112,000 characters, which overflowed a 32,768-token context. Runs on the user's own server leave them out, which brought it to 52,000.

That is still about 16,000 tokens. A trial build on Qwen4 35B with a 32,768-token context summarized after every step and wrote nothing in 12 minutes. With 65,536 it wrote the game and passed the build within minutes. The studio therefore refuses a model server that gives less than 65,536, or that doesn't say and the user hasn't either.

The same trial showed three more things, now fixed for every OpenCode run:
- Code Mode offers worktrees, automations, and picture and video generation. It is denied.
- zsh reads startup files for every command, and on a Mac set up with nix-darwin they reset `PATH`, so `playtest` wasn't found. Commands run with `/bin/sh`.
- The model kept retrying refused commands. The game's instructions now name the commands that are allowed.

## Risks / Trade-offs

- [Headless flags change often between agent releases] → Pin a tested version per agent in the registry, warn in Settings when the installed version is older, and keep the recorded-stream tests so a format change fails loudly.
- [An agent's limits are looser than Claude Code's, such as Codex's sandbox allowing any command inside the folder] → The protected-file check plus the build and playtest catch harmful edits. The design's existing risk note (a coding agent runs commands on the user's machine) applies to every agent, and install.md says so.
- [Agents differ in quality on the same request] → The playtest and repairs are the same for all of them. The skills pack narrows the gap. Settings notes that Claude Code is the agent the studio is tested with most.
- [Some agents ask for a browser sign-in on first run, which would hang a headless run] → `detect()` refuses to start a run until the agent reports a saved sign-in, and every run has the existing time limit.

## Migration Plan

Settings saved before this change have no `agent` field and are read as `claude`. Projects keep `CLAUDE.md`. The other instructions files and skills folders are written the next time a project is opened. Rolling back drops the setting, and the generated files are ignored by git.

## Open Questions

- Grok Build as installed here is `grok-build agent`, Cursor's agent CLI (2026.12.15). Write rules match only with a `**/` prefix, so the studio writes each path rule both bare and under `**/`. A model the account's plan doesn't include ends the run with an error, which the studio shows.
