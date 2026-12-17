# Game Studio

Describe a game, play it a few minutes later, then give it real art and sound from your own graphics card.

A coding agent on your computer writes the game: Claude Code, Codex, OpenCode, Gemini CLI or Grok Build, your choice. It writes with Phaser or three.js, and Claude Code is the agent the studio is tested with most. [WanGP](https://github.com/deepbeepmeep/Wan2GP) and its Deepy Prime assistant make the pictures, 3D models, music and voices, on hardware you run. The studio tests every version in a browser, keeps each one, and blocks a release that contains files you may not sell.

To use it, read [docs/install.md](docs/install.md), then [docs/make-a-game.md](docs/make-a-game.md).

## Work on it

```
bun install
bun run studio        # start from source
bun run test          # needs Chrome
bun run test:bridge   # the WanGP plugin, needs Python 3
bun run package       # programs for macOS, Linux and Windows, in release/
```

| Folder | What it holds |
| --- | --- |
| `apps/studio` | The local server and its page |
| `packages/core` | Projects, assets, versions, licenses, releases |
| `packages/agent-runner` | Runs the chosen coding agent: build, test, repair |
| `packages/playtest` | Plays a build in Chrome; serves isolated previews |
| `packages/render-wangp`, `plugins/studio_bridge` | Both ends of the connection to WanGP |
| `templates` | What a new game starts from |
| `vendor/gamedev-skills` | Pinned guides from [awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) |
| `openspec` | The plan and its tasks |

To check the connection to a real WanGP machine, which makes one picture: `STUDIO_LIVE_HOST=http://127.0.0.1:7860 bun test packages/render-wangp`.

To check a real coding agent on this computer, which makes two small requests on your account: `STUDIO_LIVE_AGENT=codex bun test packages/agent-runner/test/live.test.ts` (or `claude`, `opencode`, `gemini`, `grok`).

## License

Apache-2.0. WanGP is a separate project with its own license, is not included here, and does not endorse this one.
