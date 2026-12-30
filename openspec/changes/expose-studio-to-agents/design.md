# Design

## Context

See proposal.md for why. Observed on 2026-12-18 in this repository:

- `serveStudio` listens on `127.0.0.1`, refuses any other host name or foreign origin, and makes a new key on every start. That one key opens everything in `/api`.
- `POST /api/projects/:id/ask` returns `{}` at once. The outcome appears only as chat messages in the project's state. Errors thrown before the work starts, for example in `begin()`, go to the terminal.
- A request may take 45 minutes by default. One change runs per game, but nothing limits how many games build at once.
- The preview runs on a random port, on this computer only. The playtest saves its screenshots in the project's `.playtest` folder.

Observed in a running Paperclip `2026.1207.0`, in a container on another computer:

- It has a gateway for MCP connections, with default deny, approval for each tool and an audit log. It accepts private network addresses unless it is deployed as public.
- The gateway gives a tool call 10 seconds by default and 60 at most. Its constant for the largest answer is 1,000,000 bytes.
- It rates tools from their MCP annotations: read, write or destructive. Destructive tools are held back until reviewed.
- Only its `claude_local` and `codex_local` adapters hand these connections to the agent. `opencode_local` does not, so those agents call endpoints with `curl`.
- The container can reach a Tailscale HTTPS address served by this computer.

## Goals / Non-Goals

**Goals:**
- One endpoint that works for Claude Code, Codex and plain `curl`, on this computer or another.
- No new way to run games. The endpoint calls the same `Studio` and `OpenProject` code as the page.

**Non-Goals:**
- A public or multi-user service. The endpoint is for the user's own agents. Offering WanGP to others also needs a separate license from its author.
- Attachments, choosing the coding agent or model, and single-asset controls for agents. They can come later.
- Live previews for agents on another computer.
- Telling Paperclip when work is done. Its own issue monitor can wake the agent to check.

## Decisions

### 1. MCP for agents, not the existing API

| | Page's API, as it is | MCP endpoint |
| --- | --- | --- |
| Key | New on every start, opens everything | One per agent, lasting, removable |
| What an agent can do | Everything, including publishing and passwords | Eight tools |
| How it learns the calls | Instructions kept up to date by hand | The tools describe themselves |
| Paperclip's approvals and audit log | Bypassed | Apply for Claude Code and Codex agents |
| Outcome of a request | Read from chat messages | Recorded for each request |
| Change to the page | Can break agents | Doesn't |
| Work to build | Little, but keys, scopes, outcomes and remote access are still needed | Those, plus a thin MCP layer |

Most of the work is the same either way, so the MCP layer is a small extra cost. An agent without MCP support isn't left out, because an MCP tool call is one HTTP POST.

- *Alternative: a second, public REST API with its own keys.* It needs the same safety work, and Paperclip can't govern it or offer it as tools.
- *Alternative: a separate MCP program that calls `/api`.* It would need the page's key, which changes on every start, and it is one more thing to run.
- *Alternative: a Paperclip plugin.* It ties the studio to one orchestrator.

### 2. Inside the studio's server, one connection per call

`/mcp` is a route in `serveStudio`. It uses the official TypeScript package (`@modelcontextprotocol/server`), whose web-standard transport runs on Bun. Each POST makes a new server and transport without a session, so a restart loses nothing and a lone `curl` call works. Answers are plain JSON, not a stream. The package is bundled, and `scripts/package.ts` adds its license notice.

- *Alternative: write the protocol by hand.* It is small today, but Paperclip already speaks both the older and the 2026-07-28 version, and the package tracks those.

### 3. Tools

| Tool | Rated | Returns |
| --- | --- | --- |
| `list_games` | read | Games the agent may see, whether one is being worked on, requests left today |
| `get_game` | read | Name, intent, current request and stage, recent requests with outcomes, versions, assets and what they wait for, what blocks a release |
| `get_screenshots` | read | Up to two pictures from the last passing playtest |
| `create_game` | write | Game id and request id |
| `request_change` | write | Request id |
| `stop_request` | write | The request's state |
| `restore_version` | write | Request id |
| `export_release` | write | Request id. The outcome holds the AI disclosure text or the blocking reasons |

Write tools set `destructiveHint: false` explicitly, because MCP assumes `true` when it is missing and Paperclip would hold them back. That is accurate: every version is kept. Refusals are tool results marked as errors, using the same plain sentences the page shows.

`get_game` is built field by field, never by trimming `project.state()`, so a field added for the page doesn't reach agents by accident.

### 4. A record for each request

`OpenProject` gains a list of agent requests in `.studio/requests.json`: id, the agent's key id, the name the agent chose, a hash of the inputs, kind, state, summary, problems and times. The record is written as `working` before the tool answers. This closes today's gap, where the work hasn't started yet and the game looks idle. `change()`, `begin()`, `restore()` and `release()` report their outcome to it, including errors that now only reach the terminal. The outcome `timeout` from `runRequest` is recorded as failed. `recover()` marks an unfinished record as interrupted.

Names for `create_game` are looked up across games, so they are kept in the studio's own folder. That entry is written before the project folder is made. If the studio stops between the two, the next call with that name reports the request as interrupted, and the agent uses a new name.

The tool uses the coding agent's last known readiness to refuse quickly. The full check, which starts another program, runs after the answer.

### 5. Waiting without burning tokens

There is no "wait until done" tool, since Paperclip would cut it off after 10 seconds. The skill tells the agent to schedule an issue monitor for about 10 minutes later, end its run, and call `get_game` when it wakes. Answers for running work include how long it has been going and a suggested time to check again.

### 6. Keys

A key is 32 random bytes with the prefix `gs_agent_`, sent as `Authorization: Bearer`. `settings.json` keeps its id, name, SHA-256 hash, creation date and last use. A plain hash is enough for a random key. Comparison takes constant time, like the page's key. The page's `/api` never looks at these keys.

Games made by agents and games shared by the user are listed in `settings.json`, not in the game, so a coding agent that edits the game can't share it.

### 7. Reaching the studio from another computer

The studio keeps listening on `127.0.0.1`. The user forwards only `/mcp` with a tool they already trust and enters that address in Settings. With Tailscale:

```
bun run studio --port 4777
tailscale serve --bg --https=4777 --set-path=/mcp http://127.0.0.1:4777/mcp
```

The host check becomes: this computer's names for every path, plus the saved address for `/mcp` only. Any request to `/mcp` with an `Origin` header is refused, as agents don't send one. Settings shows the full endpoint address, and warns when the studio was started without `--port`, since the address would change on each start.

- *Alternative: listen on all network interfaces.* It would expose the page and the preview ports, without encryption.
- *Alternative: run the studio on Paperclip's computer.* It works with the same endpoint and is worth it if the studio's computer sleeps often. That computer then needs Chrome and a signed-in coding agent. A container still can't use the host's `127.0.0.1`, so the forwarding step stays.

### 8. Limits belong to the studio

Paperclip can ask for approval and limit rates, but only for calls through its gateway. Agents that use `curl` skip it. So the studio enforces the single running request and the daily number itself. `create_game`, `request_change` and `export_release` count. The day is the computer's local day.

## Risks / Trade-offs

- [An agent's words become code that the studio builds and runs on this computer, and that code can do what the user can] → The same risk exists for the user's own requests, but an agent may pass on text a stranger wrote. The guide says to give keys only to agents that don't read outside messages. `explore-coop-sandbox` is the real fix, and the Agents section recommends it once it exists.
- [A stolen key] → It can build and change agent games up to the daily limit. It can't publish, read settings or reach the user's other games. Removing it takes effect at once.
- [The studio's computer is asleep or the studio is closed] → Calls fail. The skill tells the agent to report this and not to start the game elsewhere.
- [Paperclip's gateway may not pass pictures on to the agent] → Not confirmed. Task 1.2 tests it first. If it fails, the skill has those agents fetch the pictures with `curl`, and the spec stays the same.
- [A local model handles many tool descriptions badly] → Only eight tools with short descriptions, and the skill has ready-made calls.
- [The user adds this endpoint to their own OpenCode, Gemini CLI or Grok Build setup, and the studio's coding agent then sees the studio's tools] → Claude Code and Codex runs already ignore the user's MCP servers. The limit of one running request stops the others from looping.

## Migration Plan

Nothing changes until the user adds an agent. Older settings files have none of the new fields, which are read as off. To undo: remove the agents in Settings and run `tailscale serve --https=4777 off`. Games made by agents are normal games and stay.
