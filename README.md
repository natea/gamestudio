# Game Studio

Describe a game, play it a few minutes later, then give it real art and sound from your own graphics card.

A coding agent on your computer writes the game: Claude Code, Codex, OpenCode, Gemini CLI or Grok Build, your choice. It writes with Phaser or three.js, and Claude Code is the agent the studio is tested with most. [WanGP](https://github.com/deepbeepmeep/Wan2GP) and its Deepy Prime assistant make the pictures, 3D models, music and voices, on hardware you run. The studio tests every version in a browser, keeps each one, and blocks a release that contains files you may not sell.

[![Watch the 69-second explainer](site/media/explainer-poster.jpg)](site/media/explainer.mp4)

**[Watch the explainer video](site/media/explainer.mp4)** · **[Landing page](https://natea.github.io/gamestudio/)**

To use it, read [docs/install.md](docs/install.md), then [docs/make-a-game.md](docs/make-a-game.md).

## How a game gets made

| 1. Describe it | 2. Play it |
| --- | --- |
| ![The home page, where you describe a game](docs/images/make-a-game/home.png) | ![Playing the first version, with the chat beside it](docs/images/make-a-game/play.png) |
| **3. Make the art and sound** | **4. Go back to any version** |
| ![The Assets tab, with pictures made by WanGP](docs/images/make-a-game/assets.png) | ![The History tab, listing every version](docs/images/make-a-game/history.png) |

<img src="docs/images/make-a-game/settings.png" alt="Settings: five coding agents, all ready, and WanGP ready on an NVIDIA GB10" width="320" align="right">

**Bring your own parts.** On the Settings page you pick the coding agent: Claude Code, Codex, OpenCode, Gemini CLI or Grok Build. WanGP can run on another computer, such as a DGX Spark down the hall or across town over Tailscale. The studio only needs its address.

The whole walk-through is in [docs/make-a-game.md](docs/make-a-game.md).<br clear="right">

![How Game Studio, the coding agent, gamedev-skills and WanGP on a DGX Spark fit together](docs/media/architecture.png)

## Games made with it

| [Glowberry](https://nateaune.itch.io/glowberry) | [Spellchess](https://nateaune.itch.io/spellchess) |
| --- | --- |
| ![Glowberry: a fox sneaks past the owl's searchlight](docs/media/glowberry/1-searchlight.jpg) | ![Spellchess: the queen casts Astral Storm](docs/media/spellchess/1-astral-storm.jpg) |
| A fox gathers glowing berries past an owl's searchlight. Every berry you carry makes you glow brighter. | Chess against Scarlet, a sorceress. Every capture is a spell. |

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
| `vendor/minecraft-skills` | Pinned guides for Minecraft mods from [minecraft-agent-skills](https://github.com/Jahrome907/minecraft-agent-skills) |
| `skills` | Game Studio's own guide for the Minecraft version mods are made for. It wins over the pinned ones |
| `packages/minecraft` | Building, testing and releasing Minecraft mods |
| `openspec` | The plan and its tasks |

To check the connection to a real WanGP machine, which makes one picture: `STUDIO_LIVE_HOST=http://127.0.0.1:7860 bun test packages/render-wangp`.

To check a real coding agent on this computer, which makes two small requests on your account: `STUDIO_LIVE_AGENT=codex bun test packages/agent-runner/test/live.test.ts` (or `claude`, `opencode`, `gemini`, `grok`).

## Credits

Game Studio stands on two projects made by other people. Thank you to both.

- **[awesome-gamedev-agent-skills](https://gamedev-skills.github.io/awesome-gamedev-agent-skills/)** by [Abhishek Barali](https://github.com/AbhishekBarali) and the [gamedev-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) contributors: the game development guides the coding agent follows. A pinned copy is in `vendor/gamedev-skills`, with its license.
- **[minecraft-agent-skills](https://github.com/Jahrome907/minecraft-agent-skills)** by Jahrome907: 13 guides for Minecraft mods (MIT license). A pinned copy is in `vendor/minecraft-skills`, with its license. Game Studio is not an official Minecraft product, and is not approved by or associated with Mojang or Microsoft.
- **[WanGP](https://wangp.ai/)** and its Deepy Prime assistant, by [deepbeepmeep](https://github.com/deepbeepmeep/Wan2GP) and the WanGP community: it runs the open models that make every picture, 3D model, piece of music and voice.

Also thanks to the makers of the open models listed in [packages/core/policy/models.json](packages/core/policy/models.json), of the coding agents, and of Phaser, three.js, Remotion (the explainer video, in `video/`) and itch.io.

## License

Apache-2.0. WanGP is a separate project with its own license, is not included here, and does not endorse this one.
