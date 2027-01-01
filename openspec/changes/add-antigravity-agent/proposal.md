# Proposal

## Why

Google moved personal accounts off Gemini CLI. Since June 18, 2026, free accounts and Google AI Pro and Ultra plans work only with Antigravity CLI (`agy`). Gemini CLI is left for companies with a Code Assist license and for paid API keys. The studio offers Gemini CLI only, so someone with a personal Google account can no longer build games with it, and Settings sends them to install a program that will refuse their account.

Google's terms allow this use: running the unmodified Antigravity CLI in headless mode, including from another program, is permitted. Using its sign-in tokens directly in other software, or sharing one account between several people, is not.

## What Changes

- Settings, **Coding agent** gets a sixth choice: **Antigravity CLI**. It shows whether `agy` is installed and signed in, and how to fix it if not.
- When chosen, it builds and changes games like the other agents: headless, in the game's folder, on the user's own Google account, with the same limits, guidance and checks.
- The studio passes its limits with each run and never edits the user's own Antigravity settings. The user's own looser settings don't loosen a game's run.
- Gemini CLI stays, but its text says who can still use it: a company Code Assist license or a paid API key. Personal accounts are pointed to Antigravity CLI.
- The docs explain how to sign in on a server without a screen, such as a DGX Spark.

Not included: paying by Gemini API key through Antigravity, its multi-agent features, its cloud agents, and choosing its reasoning effort separately (the model names already carry it, such as `gemini-helium-high`).

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `coding-agents`: adds Antigravity CLI as a supported agent, and says which Google accounts each of the two Google agents works with. This capability comes from `add-agent-choice`, which is not archived yet, so the delta here adds requirements beside it. Where that change lists five agents by name, this one makes it six.

## Impact

- `packages/agent-runner`: one new runner, `antigravity.ts`, an entry in the agent list, its argument names in the shared tool mapping, and recorded event streams for the tests.
- `apps/studio`: no new screens. The Settings list, the first-run screen and the "not ready" message are built from the agent list. One sentence on the first-run screen names the agents and needs the new one.
- `packages/core`: no change expected. `agy` reads `AGENTS.md`, `GEMINI.md` and `.agents/skills`, which the studio already writes.
- Docs and site: README, install.md, make-a-game.md, and the site's list of agents.
- No new runtime dependencies. The user installs `agy` and signs in to it.
- Testing uses the user's own Google account quota.
