# Proposal

## Why

Agents in an orchestrator such as Paperclip can plan a game, but they can't build one: the studio only works for a person sitting at its page. Its API is private to that page. The key changes on every start, gives full control including passwords and publishing, and works only from the same computer. Paperclip often runs on another one.

## What Changes

- The studio gets an **MCP endpoint** at `/mcp`, next to its page. An agent can start a game, ask for changes, follow the work, see the playtest screenshots, go back to an earlier version and export a release.
- **MCP instead of the existing API.** Agents do not call `/api`. That stays private to the studio's page and can change with it. The two share the same code underneath. The reasons are in design.md, decision 1.
- Settings gets an **Agents** section, off until the user adds the first agent. Each agent has its own named key, shown once and removable at any time.
- The user can enter one more address for the endpoint, such as a Tailscale name, so agents on another computer can reach it. The studio still listens only on its own computer, and the page and `/api` are never served at that address.
- Every tool answers within seconds. Building takes minutes, so a request returns an id, and the agent checks later how it ended.
- Agents can only see and change games they made, plus games the user shares with them.
- **What agents can't do:** publish to itch.io, change settings, passwords or limits, approve assets that wait for the user, or confirm license conditions. Those stay with the user.
- A limit on agent requests: one at a time, and 20 a day unless the user changes it.
- A guide and a ready-made skill for Paperclip, covering agents that receive MCP tools directly (Claude Code and Codex) and agents that don't (OpenCode), which call the same endpoint with `curl`.

## Capabilities

### New Capabilities
- `agent-access`: letting outside agents build and change games through the studio, with their own keys, a limited set of tools, and the final decisions kept with the user.

### Modified Capabilities
None. `openspec/specs/` is still empty because no earlier change is archived. The requirements in the `bootstrap-game-studio` and `add-agent-choice` changes keep holding: an agent's request goes through the same build, playtest, repair and license checks as the user's own.

## Impact

- `apps/studio`: the `/mcp` route and its address and key checks in `server.ts`; tools in a new file; keys, address and limits in the saved settings; a record of each request and its outcome in `project.ts`; the Agents section in Settings; the agent's name on its messages in the chat; a Share with agents switch for each game.
- `packages/playtest`, `packages/core` and `packages/agent-runner`: no change in behavior expected.
- New dependency: the official MCP TypeScript server package and the schema library it needs. Both go into the packaged program and its notices.
- Docs: a new `docs/agents.md`, a section in `install.md`, and the Paperclip skill in `integrations/paperclip/`.
- Security: an agent with a key can cause code to run on the studio's computer, because the studio builds and runs what it asks for. design.md lists the limits and what they don't cover.
- Cost: every request uses the user's own coding agent account, and may use the graphics card. Paperclip's budgets don't see this.
