# Install Game Studio

Game Studio runs on your computer and opens in your browser. It builds web games from a description. With WanGP connected, it also makes their art, 3D models and sound. On Linux it can make Minecraft mods too.

## What you need

| | Why |
| --- | --- |
| A coding agent, signed in: Claude Code, Codex, OpenCode, Gemini CLI or Grok Build | Writes the games, using your own account. See [Choose a coding agent](#choose-a-coding-agent) |
| Chrome, Edge or Chromium | Plays and tests the games |
| [Git](https://git-scm.com) | Saves a version after every change |
| An internet connection, the first time | Downloads the game engine |
| WanGP on a computer with a graphics card (optional) | Makes the art and sound. Without it, games use placeholders |
| An ElevenLabs account (optional) | Makes sound effects without a graphics card, and music on a paid plan, for credits from your plan. The free plan is only for games you never sell |

## Start it

1. Unpack the download for your system.
2. Start the program:
   - **macOS:** in Terminal, go to the folder and run `./game-studio`. The program is not signed by Apple yet. If macOS refuses to open it, run `xattr -d com.apple.quarantine game-studio` once, only for a copy you got from us.
   - **Linux:** run `./game-studio`.
   - **Windows:** run `game-studio.exe`. Windows may warn that the publisher is unknown. Choose More info, then Run anyway.
3. Your browser opens the studio. The link holds a key, so don't share it.

Games are saved in the `Games` folder in your home folder. Settings are in `.gamestudio`.

## Choose a coding agent

The coding agent writes and repairs the games. Install one of these and sign in to it once in a terminal. The studio never asks for or stores the agent's keys. [Set up the coding agents](coding-agents.md) has every command, also for a server without a screen.

| Agent | Get it | Sign in | Tested with |
| --- | --- | --- | --- |
| [Claude Code](https://claude.com/claude-code) | from its site | run `claude` and sign in | 2.1.350 |
| [Codex](https://developers.openai.com/codex/cli) | from its site | run `codex login` | 0.177.4 |
| [OpenCode](https://opencode.ai) | from its site | run `opencode auth login` and choose a provider | 2.4.5 |
| [Gemini CLI](https://github.com/google-gemini/gemini-cli) | from its site | a paid API key in `GEMINI_API_KEY`, or a company Code Assist license. Personal Google plans no longer work with it | 0.47.0 |
| [Grok Build](https://docs.grok.com/build) | the desktop app from its site, which has the `grok-build` command | run `grok-build agent login`, or set `GROK_BUILD_API_KEY`. Its default model must be one your plan includes, such as a Grok model | 2026.12.15 |

On its first start the studio chooses the first agent in this list that is ready. Change it in **Settings**, **Coding agent**, which shows whether each one is installed and signed in, and how to fix it if not. Claude Code is the agent the studio is tested with most. Gemini CLI has not yet been run end to end with the studio.

The agent runs commands on your computer, in the game's folder, with your account. The studio lets it build and playtest the game and edit the game's own files, and refuses git and other commands where the agent allows that. Codex can't refuse single commands, so it runs in its own sandbox, which keeps it inside the game's folder without network access. After every run the studio checks its own files (the project settings, the asset list and files, and the instructions it gives the agent). A run that changed one is undone, whichever agent made it.

Switching to another agent starts a new conversation for each game the next time you ask for a change. Every earlier version stays in History.

### Choose its model

Each agent uses its own default model until you choose another under it in **Settings**, **Coding agent**.

- **Claude Code and Codex** show a menu of the models your account has. Getting the list sends no request to a model. Choose **Other** to type a name that isn't in it.
- **OpenCode** lists every model of every provider you signed in to, often hundreds. Type part of a name to search them.
- **Gemini CLI and Grok Build** have a field for the model's name.

If an agent can't give its list, you get the field too. The studio passes a name on as you typed it.

OpenCode can also use a model on your own server, so building games costs nothing per request. Any server with an OpenAI-style API works, such as vLLM, SGLang, LM Studio or Ollama:

1. Choose OpenCode and turn on **Use my own model server**.
2. Enter the address, such as `http://my-server:30000/v1`, and the key if the server has one. The key is saved in your system's keychain.
3. Enter the model's name as the server lists it. Leave it empty if the server has only one.
4. Choose **Save model**. The studio checks that the server answers and has the model.

- **No paid fallback.** If the server is off, the request stops and says so.
- **Context.** The studio asks the server how much the model can read at once. Building games needs at least 65,536 tokens, so a model with less is refused. Ollama only says while the model is loaded, and often gives far less than the model can do: set `OLLAMA_CONTEXT_LENGTH`, then enter the same number in the studio.
- **Your OpenCode setup.** With your own server, OpenCode runs without your personal plugins, MCP servers and Claude Code skills, which can fill a local model's context.
- **Pictures.** Turn on **This model can look at pictures** only if it can. It is then shown the playtest's screenshots.
- **Sharing a graphics card.** A large model and WanGP may not fit in memory together. If they don't, build with placeholders first, then stop the model and make the art.

## Connect WanGP

1. Install [WanGP](https://github.com/deepbeepmeep/Wan2GP) by following its own guide, and read [its license](https://github.com/deepbeepmeep/Wan2GP/blob/main/LICENSE.txt). It is a separate project, and its author did not make or endorse Game Studio. Tested with version 21.33.
2. In WanGP, turn on Deepy and choose Deepy Prime.
3. Copy the `studio_bridge` folder from this download into WanGP's `plugins` folder. Turn it on in WanGP's Plugins tab and restart WanGP.
4. In Game Studio, open Settings and enter WanGP's address, such as `http://127.0.0.1:7860`.

If WanGP runs on another computer, use HTTPS, an SSH tunnel or a private network such as Tailscale, and set a password in WanGP. Your password is saved in your system's keychain, never in a game.

## Connect ElevenLabs for sound effects

ElevenLabs can make a game's sound effects on its own computers, so they need no graphics card. On a paid plan it can make music as well: see [Music at ElevenLabs](#music-at-elevenlabs). Voices, pictures and 3D models are not made there.

1. Pick a plan at ElevenLabs. A game you sell needs a paid plan. The free plan works only for games set to **Never sell it**: see the free plan rule below.
2. Make an API key at [elevenlabs.io](https://elevenlabs.io/app/developers/api-keys). If you limit what the key may do, give it access to **Sound Effects** and **User**. You can also give the key a credit limit there, which Game Studio does not have.
3. In Game Studio, open Settings, paste the key under **ElevenLabs** and choose **Connect**. The studio checks the key without spending credits, then shows your plan and the credits left. The key is saved in your system's keychain, never in a game or a settings file.
4. In the list at the top, **Sound effects** is now set to ElevenLabs. You can set it back to WanGP at any time. **Disconnect** deletes the key and sends sound effects back to WanGP.

What to know before you use it:

- **It costs credits.** Every sound effect is paid for from your ElevenLabs plan, and how many credits depends on its length. No sound is made until you approve it on the Assets tab, even when **Ask before making art and sound** is off. Settings shows the credits left, read again after every sound.
- **A sound is never sent twice by itself.** If the connection breaks while a sound is being made, the studio marks it as failed and says ElevenLabs may have charged for it. Check the credits left, then choose **Make again** if you still want it.
- **The descriptions of your sounds are sent to ElevenLabs.** Nothing else about the game is.
- **The free plan is for games you never sell.** ElevenLabs' [terms of use](https://elevenlabs.io/terms-of-use) allow the free plan for non-commercial use only. With a free plan's key, the studio makes sounds only for a game set to **Never sell it** (chosen when you create the game, or on its Release tab), and sends nothing for a game set to **Sell it**. Each sound's record says which plan made it. If you later set the game to **Sell it**, the Release tab lists every free-plan sound, and each must be made again with a paid plan's key. Upgrading the plan does not clear a sound that was made before. ElevenLabs does not say what counts as commercial, so a free game that earns money another way, such as ads, donations or a paid version, may count. That call is yours.
- **No sound library.** [ElevenLabs' terms](https://elevenlabs.io/creative-terms) allow the sounds inside your game. They do not allow sharing or selling them as standalone files or as a sound pack. This is a summary, not legal advice.

### Music at ElevenLabs

ElevenLabs can make a game's music too, with the same key. It is off until you choose it, because a music track costs far more credits than a sound effect.

1. You need a **paid** ElevenLabs plan. The free plan has no access to music, so the choice does not appear with a free plan's key, and sound effects keep working as before. If you limit what your key may do, give it access to **Music** as well.
2. In the list at the top of Settings, set **Music** to ElevenLabs.
3. On a game's Assets tab, the line at the top says how many tracks and how many seconds of music ElevenLabs will make. Nothing is made until you approve it.

What to know before you use it:

- **A game that earns money has limits.** [ElevenLabs' music terms](https://elevenlabs.io/music-terms) allow the music in a game that earns nothing. A game that earns money by sales, ads or any other way may use it only while the game has earned under US$500,000 and all your games together earned under US$1,000,000 in your last financial year. For a game set to **Sell it**, the studio asks you to confirm both before a track can be made or released. Above the limits you need ElevenLabs' Enterprise Music plan, and the terms give 60 days to change plan once a game passes them. This is a summary, not legal advice.
- **Tracks are half a minute long**, or shorter when the asset's longest length is shorter, the same as music from WanGP. They are instrumental and saved as MP3, as ElevenLabs made them.
- **A loop may not be seamless.** ElevenLabs has no setting for loops, so the studio asks for one in the description and does not edit the ends. Listen to it in the game. If the join is audible, make it again or use your own file.
- **No music library.** The tracks may not be shared or sold as standalone files.
- A track is never sent twice by itself, as with sound effects. A long track can take ElevenLabs some minutes.

## Make pictures with Higgsfield (optional)

Higgsfield makes pictures, sprites and textures on its own computers, so you need no graphics card. Each picture costs money from your own Higgsfield account, and the studio asks before it makes any. 3D models and voices still need WanGP, and so do music and sound effects unless you connect ElevenLabs. There are two ways to connect, both in Settings under Higgsfield.

**With your plan.** This reaches the better models and spends your plan's credits.

1. Install the Higgsfield program from [higgsfield.ai/cli](https://higgsfield.ai/cli) and run `higgsfield auth login` in a terminal once. You don't need the skills that page also offers. The studio never sees that sign-in.
2. In Settings, **Higgsfield**, choose **With your plan** and then **Connect**. The studio shows the price of one picture and the credits you have left.
3. Choose the picture model:

| Model | About, per picture |
| --- | --- |
| GPT Image 2.6 | 0.75 credits, about $0.04 |
| Nano Banana 3 (cheaper) | 0.5 credits, about $0.025 |

Both follow the game's style picture and make transparent sprites themselves. The price shown in Settings comes from Higgsfield when you connect, so trust it over this table.

**With an API key.** This reaches one model, Z-Image Turbo, and charges your Higgsfield API balance, which is separate from a plan's credits. Make a key at [open.higgsfield.ai](https://open.higgsfield.ai/api-keys) and paste it as it is under "With an API key". It is kept in your system's keychain.

With more than one maker connected, "Pictures are made by" at the top of the section chooses which one new pictures use. The descriptions of your assets, and with a plan the game's style picture, are sent to Higgsfield, which may train on them and on the pictures.

## Make a game

See [make-a-game.md](make-a-game.md) for the steps from an idea to a release.

## Make Minecraft mods

Mods are built and tested by a studio on Linux, on an arm64 or x64 processor. On a Mac or Windows the choice is there but says so: run the studio on a Linux computer and [open it from yours](#use-it-from-another-computer). You can play the mods on any computer with Minecraft: Java Edition.

On the studio's computer, install what the tests need. On Ubuntu:

```sh
sudo apt install git tar unzip xvfb
```

It also needs systemd, which limits how much memory a mod's test may use.

The first time you make a mod, the studio lists what it will download: Java, Gradle, Minecraft and Fabric, about 1 GB. It starts only when you agree, and needs 4 GB of free space. The tools go in `.gamestudio/minecraft`. If a download breaks off, choose **Try again**.

To play a mod in the browser, the studio downloads one more program after you agree: [Selkies](https://github.com/selkies-project/selkies) 2.3.2, 48 MB, under the [Mozilla Public License 2.0](https://github.com/selkies-project/selkies/blob/main/LICENSE). It sends the game's picture and sound to your browser through the studio, and opens no port of its own. It was tried on a DGX Spark, where the graphics chip draws the game and packs the picture. Without such a chip the processor does both, and we have not tried that.

To free that space again, run `chmod -R u+w ~/.gamestudio/minecraft && rm -r ~/.gamestudio/minecraft`. Your mods stay, and the studio asks before it downloads the tools again.

See [Make a Minecraft mod](make-a-game.md#make-a-minecraft-mod) for the steps.

## Publish to itch.io

Install [butler](https://itch.io/docs/butler/installing.html), run `butler login` once, and create the game's page on itch.io. The studio's Release tab does the rest, and asks before every upload.

The Release tab can also fill in the page's text, pictures and AI disclosure. For that it opens a separate Chrome window, where you sign in to itch.io yourself. The sign-in is kept in `.gamestudio/itch-browser`, apart from your normal browser, until you choose **Sign out of itch.io**. Treat that folder like a password: whoever has it can use your itch.io account. The studio doesn't tell coding agents about it, but they run under your account, so sign out when you're done if that worries you.

## Use it from another computer

With [Tailscale](https://tailscale.com) on both computers, start the studio with this computer's Tailscale name:

```sh
game-studio --port 4777 --share my-computer.my-tailnet.ts.net
```

It prints a second link for the other computer. The other computer needs only a browser and Tailscale: games, the coding agent and WanGP all stay behind this one. The bare address without the part after `#` is refused until that browser has opened the full link once.

With a fixed `--port`, the link stays the same each time the studio starts, so it can be bookmarked. To make every old link stop working, delete `.gamestudio/link-key` and start the studio again.

Share the link only with people you trust with this computer's studio. They can change and delete any game, change the settings, use your coding agent's account and upload to your itch.io. The studio refuses to share on any address that isn't Tailscale's, because only Tailscale encrypts the traffic.

To keep the studio running all the time on a server, see [run-as-a-service.md](run-as-a-service.md).

## Remove it

Delete the program and the `.gamestudio` folder. Your games stay in `Games`.
