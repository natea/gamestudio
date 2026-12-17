# Recorded agent streams

Each folder holds four event streams for one coding agent: `normal`, `refused` (a command outside the allowed set),
`protected` (an attempt on a file only the studio may write) and `error`. `fake-agent.ts` replays them.

- **claude**, **codex**, **opencode**: recorded from real headless runs in December 2026 (Claude Code 2.1.350, Codex 0.177.4,
  OpenCode 2.4.5), with paths shortened to `/game` and the machine's own setup removed. `normal` and `refused` for Claude and
  OpenCode are cut from the same run; OpenCode's `normal` drops the refused `git log` and that clause of its reply.
- **gemini**: written from the event code of Gemini CLI 0.47.0 (`stream-json`: `init`, `message`, `tool_use`, `tool_result`,
  `error`, `result`). No signed-in Gemini CLI was available to record from. Record real ones with `STUDIO_LIVE_AGENT=gemini`.
- **grok**: recorded from `grok-build agent` 2026.12.15 with a Grok model. `normal` is `refused` without its git calls, so its
  closing text still mentions git. `error` is a real run whose model the plan didn't include; `error.err` is what it printed.
