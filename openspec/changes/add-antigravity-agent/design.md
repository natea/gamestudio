# Design

## Context

Each coding agent is one small class over `CliRunner` in `packages/agent-runner`: how to start it, how to read its events, and how to tell whether it is signed in. The Settings list, the first-run choice and the help texts come from the `AGENTS` list. After every run the studio compares its own files with a copy from before and undoes the run if one changed, whichever agent it was.

Antigravity CLI fits that shape. Checked on January 1, 2027 against Google's docs and `agy` 1.6.5 on a Mac, without sending a prompt:

| Need | What `agy` has | Source |
| --- | --- | --- |
| Headless run | `agy -p`, no time limit by default | [Headless mode](https://antigravity.google/docs/cli/headless/) |
| Events | `--output-format stream-json`: `init`, `step_update`, then `result` with a status | same |
| Continue | `--conversation <id>`, with the id in the events | same |
| Model | `--model`; an unknown name fails, with no silent replacement | same |
| Signed in? | `agy login --status` exits 0 or 1 | `agy login --help` |
| Sign in on a server | `agy login --no-browser` shows a link and takes a code | same |
| Limits | allow, ask and deny rules for commands, files, web pages and MCP; deny wins | [Permissions](https://antigravity.google/docs/permissions/) |
| Limits for one run | `--settings` takes a file or JSON and is never saved | [Settings](https://antigravity.google/docs/settings) |
| Guidance | reads `AGENTS.md`, `GEMINI.md` and `.agents/skills` | [Rules](https://antigravity.google/docs/rules/), [Skills](https://antigravity.google/docs/skills/) |
| Permission to do this | running it headless from another program is allowed | [Terms](https://antigravity.google/terms), [FAQ](https://antigravity.google/docs/faq/) |

On the DGX Spark: Google publishes a Linux arm64 build (1.6.7), the install script accepts `aarch64`, and the install goes to `~/.local/bin`, which the studio's service already searches. A Secret Service, where `agy` keeps its sign-in on Linux, is running there.

## Goals / Non-Goals

**Goals:**
- Build games on a personal Google account, with the limits and checks every other agent has.
- Work on a Mac and on the DGX Spark service.

**Non-Goals:**
- Paying per token with a Gemini API key through Antigravity. It needs a setting in the user's own file. People with a key can keep using Gemini CLI.
- Removing Gemini CLI. Companies can still use it.
- Antigravity's swarms, goals, cloud agents and web interface.
- A separate field for reasoning effort. The model names carry it.

## Decisions

### 1. A runner of its own, started headless

Each request runs `agy --no-server -p --output-format stream-json --mode accept-edits --settings <file>`, with `--conversation <id>` when continuing and `--model` when one is named. The prompt goes in on stdin, as it does for the other agents, so long prompts don't meet the command line's length limit.

`--no-server` keeps the run in its own process. OpenCode's background service ignored the studio's rules (see `add-agent-choice`, decision 8), and this rules out the same problem.

- *Alternative: reuse the Gemini CLI runner.* The flags, event format and rules are all different.
- *Alternative: the Agent Client Protocol (`agy acp`).* It works for several agents, but would be a second way to run agents, for one agent.

### 2. `accept-edits` mode, never `auto`

Without a mode, `agy -p` uses `auto` when it is available. That mode runs commands it judges safe without asking. `accept-edits` lets the agent write inside the game's folder and leaves every command to the rules. Anything that would need an answer is refused and the run goes on.

`--dangerously-skip-permissions` is never used, and a test checks that.

### 3. Limits in a file for each run

The studio writes a settings file in its own tools folder before each run, as it does for OpenCode and Gemini CLI:

- allow: `command(bun run build)`, `command(playtest)`, `command(ls)`
- deny: `command(git)`, `write_file(...)` for each of the studio's files with absolute paths, `read_url(*)`, `execute_url(*)`, `mcp(*)`
- `toolPermission: "request-review"`, so a looser preset in the user's own settings doesn't apply

The docs don't say how `--settings` combines with the user's own rules. If it replaces them, all is well. If they are added together, an allow rule of the user's could let other commands run. Deny still wins, so git and the studio's files stay closed. Task 1.2 finds out.

- *Alternative: write the rules in the user's settings file.* They would then apply to all of the user's own work too.
- *Alternative: Antigravity's own sandbox.* It cuts the network, which the playtest's browser may need, and its docs say the option does nothing, without an error, where it isn't available. It can be added later.

### 4. Reading the events

`init` and every later event carry the conversation id. `step_update` with `text_delta` is the agent's text, and one with `tool_info` is a tool call. `result` ends the run: `SUCCESS` is a success, and anything else fails with its `error` text.

Its tools are `read_file`, `write_file`, `edit_file` and `run_command`, which the shared mapping already knows. Their arguments are `Path` and `CommandLine`, which it doesn't, so those two names are added. A tool step can be reported twice, as `ACTIVE` and `DONE`, and is shown once.

A refused action doesn't fail the run: `agy` notes it on stderr and exits 0. That is the behaviour the studio expects.

### 5. Environment

The runner passes on `AGY_*` and `ANTIGRAVITY_*`, and sets `AGY_CLI_DISABLE_AUTO_UPDATE=true` so the program doesn't change during a build. `GEMINI_API_KEY` is left out: it belongs to Gemini CLI, and passing it could move a run from the user's plan to paid use.

On Linux the sign-in is read over D-Bus. The studio removes `DBUS_SESSION_BUS_ADDRESS` from an agent's environment today. If `agy` can't find the sign-in without it, this runner alone gets that variable.

### 6. Place in the list

Antigravity CLI goes after OpenCode and before Gemini CLI. That order decides what a new install picks. The first three have been run more with the studio, and of the two Google agents this is the one most people can use.

### 7. Gemini CLI's text

Its sign-in help changes from "sign in with Google, or set GEMINI_API_KEY" to a company Code Assist license or a paid key, and names Antigravity CLI for personal accounts. Nothing else about it changes.

## Risks / Trade-offs

- [The sign-in may not survive a restart of the Spark] → `agy` keeps it in the system's keyring, which on a server can stay locked until someone signs in with a password. Task 1.4 tests this. If it stays locked, install.md says to run `agy login` again, and Settings shows "Not signed in" instead of failing mid-build.
- [A sign-in made over ssh may not be seen by headless runs] → A user has reported this on Linux (Antigravity CLI issue 2945). Task 1.3 checks it on the Spark before the runner is written. If it fails, Antigravity ships for Mac only, and the docs say so.
- [Web search may not be refusable] → `search_web` is a tool, but the permission docs list no rule for it. Task 1.2 tries one. If there is none, install.md says that this agent can search the web. The protected-file check doesn't depend on it.
- [Quota runs out during a build] → Plans have weekly or five-hour limits. The run fails with Antigravity's message, and the game stays at its last passing version, as with any failed run.
- [Smaller models on a free plan] → Personal plans start with Gemini Helium and Hydrogen. This Mac's account lists only those two. How well they build games is unknown until task 4.2.
- [The program changes often] → The tested version is listed, Settings warns about an older one, and tests replay recorded events.
- [Sharing the studio's link] → Google's terms forbid sharing one account between people. Whoever has the studio's link uses its owner's agent. install.md says so for this agent.

## Migration Plan

Nothing to migrate. The saved agent and every game keep working. Rolling back to a version without Antigravity CLI needs another agent chosen first. Task 3.3 checks what an older version does with the unknown name.

## Open Questions

- Do `--settings` rules replace the user's own, or add to them? (1.2)
- Does the sign-in work for the Spark's service, and after a restart? (1.3, 1.4)
- Can web search be refused? (1.2)
