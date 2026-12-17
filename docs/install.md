# Install Game Studio

Game Studio runs on your computer and opens in your browser. It builds web games from a description. With WanGP connected, it also makes their art, 3D models and sound.

## What you need

| | Why |
| --- | --- |
| A coding agent, signed in: Claude Code, Codex, OpenCode, Gemini CLI or Grok Build | Writes the games, using your own account. See [Choose a coding agent](#choose-a-coding-agent) |
| Chrome, Edge or Chromium | Plays and tests the games |
| [Git](https://git-scm.com) | Saves a version after every change |
| An internet connection, the first time | Downloads the game engine |
| WanGP on a computer with a graphics card (optional) | Makes the art and sound. Without it, games use placeholders |

## Start it

1. Unpack the download for your system.
2. Start the program:
   - **macOS:** in Terminal, go to the folder and run `./game-studio`. The program is not signed by Apple yet. If macOS refuses to open it, run `xattr -d com.apple.quarantine game-studio` once, only for a copy you got from us.
   - **Linux:** run `./game-studio`.
   - **Windows:** run `game-studio.exe`. Windows may warn that the publisher is unknown. Choose More info, then Run anyway.
3. Your browser opens the studio. The link holds a key that changes every time, so don't share it.

Games are saved in the `Games` folder in your home folder. Settings are in `.gamestudio`.

## Choose a coding agent

The coding agent writes and repairs the games. Install one of these and sign in to it once in a terminal. The studio never asks for or stores its keys.

| Agent | Get it | Sign in | Tested with |
| --- | --- | --- | --- |
| [Claude Code](https://claude.com/claude-code) | from its site | run `claude` and sign in | 2.1.350 |
| [Codex](https://developers.openai.com/codex/cli) | from its site | run `codex login` | 0.177.4 |
| [OpenCode](https://opencode.ai) | from its site | run `opencode auth login` and choose a provider | 2.4.5 |
| [Gemini CLI](https://github.com/google-gemini/gemini-cli) | from its site | run `gemini` and sign in with Google, or set `GEMINI_API_KEY` | 0.47.0 |
| Grok Build | from its site (installs `grok-build`) | run `grok-build agent login`, or set `GROK_BUILD_API_KEY`. Its default model must be one your plan includes, such as a Grok model | 2026.12.15 |

On its first start the studio chooses the first agent in this list that is ready. Change it in **Settings**, **Coding agent**, which shows whether each one is installed and signed in, and how to fix it if not. Claude Code is the agent the studio is tested with most. Gemini CLI has not yet been run end to end with the studio.

The agent runs commands on your computer, in the game's folder, with your account. The studio lets it build and playtest the game and edit the game's own files, and refuses git and other commands where the agent allows that. Codex can't refuse single commands, so it runs in its own sandbox, which keeps it inside the game's folder without network access. After every run the studio checks its own files (the project settings, the asset list and files, and the instructions it gives the agent). A run that changed one is undone, whichever agent made it.

Switching to another agent starts a new conversation for each game the next time you ask for a change. Every earlier version stays in History.

## Connect WanGP

1. Install [WanGP](https://github.com/deepbeepmeep/Wan2GP) by following its own guide, and read [its license](https://github.com/deepbeepmeep/Wan2GP/blob/main/LICENSE.txt). It is a separate project, and its author did not make or endorse Game Studio. Tested with version 21.33.
2. In WanGP, turn on Deepy and choose Deepy Prime.
3. Copy the `studio_bridge` folder from this download into WanGP's `plugins` folder. Turn it on in WanGP's Plugins tab and restart WanGP.
4. In Game Studio, open Settings and enter WanGP's address, such as `http://127.0.0.1:7860`.

If WanGP runs on another computer, use HTTPS, an SSH tunnel or a private network such as Tailscale, and set a password in WanGP. Your password is saved in your system's keychain, never in a game.

## Make a game

See [make-a-game.md](make-a-game.md) for the steps from an idea to a release.

## Publish to itch.io

Install [butler](https://itch.io/docs/butler/installing.html), run `butler login` once, and create the game's page on itch.io. The studio's Release tab does the rest, and asks before every upload.

## Remove it

Delete the program and the `.gamestudio` folder. Your games stay in `Games`.
