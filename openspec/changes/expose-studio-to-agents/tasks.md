# Tasks

## 1. Prove the connection

- [ ] 1.1 Add `@modelcontextprotocol/server` and its schema library, and serve a trial `/mcp` route with one read tool that answers in plain JSON without a session. Verify: a test lists and calls the tool with the official client and with a lone `fetch`
- [ ] 1.2 Forward the trial route with Tailscale and connect a real Paperclip on another computer. Have a Claude Code agent call a tool that returns a picture. Verify: record in design.md that the call works, whether the picture arrives, and the protocol version used; correct decisions 2, 3 and 7 if anything differs
- [ ] 1.3 Build the packaged program with the new dependency and add its notices in `scripts/package.ts`. Verify: the packaged program answers a tool call, and its notices name the new packages

## 2. Keys and access

- [ ] 2.1 Save agents (id, name, hash, created, last used), the extra address, the daily limit, and the agent-made and shared games in settings. Verify: tests cover an old settings file, a restart, and that the key itself is never written to disk
- [ ] 2.2 Guard `/mcp`: agent keys, this computer's names plus the saved address, and no `Origin`. Keep the page and `/api` on this computer's names only. Verify: tests cover each refusal in the spec, including an agent key on `/api` and the page under the extra address
- [ ] 2.3 Add page API calls to add and remove an agent, set the address and limit, and share a game. Verify: tests show the key is returned once and a removed key stops working at once

## 3. Requests with outcomes

- [ ] 3.1 Record agent requests in `.studio/requests.json` before the work starts, with the states in the spec. Verify: tests cover ready, failed, stopped, time running out, and a first build that fails
- [ ] 3.2 Mark unfinished requests as interrupted in `recover()`. Verify: a test closes the studio during a request, opens it again and reads the outcome
- [ ] 3.3 Return the original request when an agent repeats a name, for new games as well. Verify: two simultaneous create calls with one name make one game, and a changed description is refused
- [ ] 3.4 Allow one running agent request and count the daily number. Verify: tests cover busy, limit reached, reset at midnight, and that the user's own requests are not limited

## 4. Tools

- [ ] 4.1 `list_games` and `get_game`, built field by field. Verify: a test with a shared game finds no password, key, host address, file path or user message in the answer, and an unshared game looks like a missing one
- [ ] 4.2 `get_screenshots`, made smaller when needed. Verify: the answer stays under 1 MB for a 3D game, and the pictures are from the last passing playtest after a failed change
- [ ] 4.3 `create_game` with a required intent, and `request_change`. Verify: a test with the scripted agent goes from create to ready, and both answer within 8 seconds when the readiness check is slow
- [ ] 4.4 `stop_request`, `restore_version` and `export_release`. Verify: tests show an agent can't stop the user's request, a restored version builds, and a blocked release returns its reasons
- [ ] 4.5 Set each tool's annotations and description. Verify: a test compares the tool list with a saved copy, so a change is always deliberate

## 5. Studio page

- [ ] 5.1 Settings, Agents: add with the key shown once, remove, last use, endpoint address, extra address, daily limit, and the warning when no fixed port is set. Verify: a browser test adds and removes an agent
- [ ] 5.2 Show the agent's name on its chat messages, and a Share with agents switch for each game. Verify: a browser test shares a game, and the agent can then read it

## 6. Paperclip guide and skill

- [ ] 6.1 Write `docs/agents.md` and link it from `install.md`: adding an agent, Tailscale, connecting Paperclip with the key in its secrets, which tools to set to ask first, who should not get a key, and removing access. Verify: follow it from start to finish on a Paperclip without the connection
- [ ] 6.2 Write `integrations/paperclip/game-studio/SKILL.md`: when to use it, how to describe a game well, request names, scheduling a monitor instead of polling, checking the screenshots, handing the release to the user, and `curl` calls for agents without MCP tools. Verify: Paperclip imports it, and it contains no scripts

## 7. Whole path

- [ ] 7.1 From a Paperclip issue, have a Claude Code agent make a small game, look at it, request one change and export a release. Verify: the game plays, the studio's chat shows the agent's name, and Paperclip's audit log shows the calls
- [ ] 7.2 Repeat create and check with an OpenCode agent using the skill's `curl` calls. Verify: it makes one game and finds the outcome after a monitor wakes it
- [ ] 7.3 Run the whole test suite, type check and lint, and `openspec validate expose-studio-to-agents --strict`. Verify: all pass
