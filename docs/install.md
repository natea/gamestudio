# Install Game Studio

Game Studio runs on your computer and opens in your browser. It builds web games from a description. With WanGP connected, it also makes their art, 3D models and sound.

## What you need

| | Why |
| --- | --- |
| [Claude Code](https://claude.com/claude-code), signed in | Writes the games, using your own account |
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
