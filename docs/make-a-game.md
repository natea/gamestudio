# Make a game

This guide walks through one game from idea to itch.io. The screenshots show Glowberry, the first game made this way. Install the studio first with [install.md](install.md).

Two tools do the work:

- **A coding agent** writes the game in Phaser (2D) or three.js (3D): Claude Code, Codex, OpenCode, Gemini CLI or Grok Build, whichever you choose in Settings. Claude Code is the one the studio is tested with most. It runs on your computer with your own account. Each game gets the guides from [awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) in its `.claude/skills` and `.agents/skills` folders, such as game feel, cameras and audio design, and the same instructions in `CLAUDE.md`, `AGENTS.md` and `GEMINI.md`.
- **WanGP with Deepy Prime** makes the pictures, sprites, 3D models, music and sounds on your graphics card. It never writes code.

## 1. Start the studio

From the program you downloaded, run `./game-studio`. From the source code, run `bun run studio` in the repository. Your browser opens the studio.

The dot at the top right says whether WanGP is connected. You can make a whole game without it; the art and sound stay placeholders until you connect it.

## 2. Describe the game

![The home page, with a game description typed in](images/make-a-game/home.png)

Write what the game is about in a sentence or two: who you play, what you do, and what makes it hard. Then choose:

- **Kind:** a 2D game with Phaser, a 3D game with three.js, a [Minecraft mod](#make-a-minecraft-mod), or let the studio decide from your description.
- **Plan:** *Sell it* or *Never sell it*. Selling allows fewer AI models, because some licenses forbid commercial use. You can change this later on the Release tab.

Choose **Make the game**. The coding agent builds the first version, plays it in a hidden Chrome window to check that it starts and responds to the keys, and repairs it if it doesn't. This takes a few minutes. The game is saved in `~/Games/<name>`.

## 3. Play it and ask for changes

![The game on the Play tab, with the conversation on the left](images/make-a-game/play.png)

The Play tab runs the newest version. Click the game before you use the keyboard. **Restart** starts it over, and **Full screen** fills the screen.

Type a change in **What should change?** and choose **Send**. One clear change at a time works best, such as "make the owl slower in the first ten seconds" or "the fox looks washed out in the light, keep it orange". The answer on the left says what changed and how it was checked. You can write the next change while one is being made.

When the studio has speech to text, you can talk instead: choose **Speak**, say what you want, then choose **Stop listening**. Your words are added to the box, where you can correct them before you send. It works for the description of a new game too, for up to 5 minutes at a time and in most languages. Recordings go only to the studio's own speech model and are not kept. See [Speak your requests](run-as-a-service.md#speak-your-requests) to set it up.

To show what you mean, add files to the message: paste a screenshot into the box, drop files anywhere on the conversation, or choose **Attach**. Up to 10 files of at most 25 MB each go with one message. Pictures show as thumbnails, sounds as players, and anything else as a download. Claude Code can open each file. Attached files stay in the game's `.studio` folder, so they are never part of a release.

To change an asset from the conversation, say which one and attach a picture of what you want, such as "give the fox a scarf like this one". Claude Code asks the studio for a new version with your note and picture as a reference. It is made at once, or, with **Ask before making art and sound** on, it waits on the Assets tab as a proposed version until you approve it.

## 4. Make the art and sound

![The Assets tab, with a picture and two versions of the fox sprite](images/make-a-game/assets.png)

As the coding agent writes the game, it lists every picture, sprite, model, music track and sound the game needs, all described in one style. Until they are made, the game shows labelled placeholder blocks.

On the Assets tab:

1. When a change is ready and WanGP is connected, the studio starts making the new assets by itself. WanGP picks a model it is allowed to use for your plan, makes each asset on your graphics card, and the game uses it once it passes its test. To approve each asset first, for example when generation costs money, turn on **Ask before making art and sound** in Settings. Then untick anything you don't want made yet and choose **Make N assets**.
   Sound effects can be made at ElevenLabs instead, with your own key and for credits from your ElevenLabs plan: see [Connect ElevenLabs](install.md#connect-elevenlabs-for-sound-effects). Because they cost credits, they always wait for your approval. A key on ElevenLabs' free plan makes sounds only for a game set to **Never sell it**; in a game you sell, such a sound shows why it is held and nothing is sent. The line at the top of the tab says how many sound effects ElevenLabs will make, and what still needs WanGP, such as music. Music can be made at ElevenLabs as well, on a paid plan and once you choose it in Settings: see [Music at ElevenLabs](install.md#music-at-elevenlabs). In a game you sell, a track first shows two revenue limits to confirm. A sound that repeats, such as wind or rain, is made as a loop when its description says it loops. If a sound fails with a note that ElevenLabs may have charged for it, check the credits left in Settings before you choose **Make again**: the studio does not send a sound twice by itself.
2. If a model needs you to confirm something before you can sell what it makes, the asset says so. Confirm each line, or choose a different way to make it.
3. Each asset keeps every version. Under one, you can:
   - **Make again**, with a note such as "with rusty edges". For pictures, sprites and textures you can also add a reference picture: paste it, drop it on the form, or choose **Add a reference picture**.
   - **Edit** its description.
   - **Use my own file**, for art you made or that is CC0.
   - **Back to placeholder**.
   - **Make others match this**, so pictures, sprites and textures made after it copy its colors and detail.

   The version marked **In the game** is the one the game uses.

## 5. Go back if something breaks

![The History tab, with one entry per change](images/make-a-game/history.png)

Every change and every new asset is saved as a version. **Go back to this** returns the game and its assets to that point. Nothing in the list is deleted, so you can come forward again.

## 6. Release it

![The Release tab: web build, AI disclosure and itch.io upload](images/make-a-game/release.png)

1. **Make the release.** The studio plays the finished build once more and checks the license of every asset against your plan. It refuses if any file is not allowed. The build goes in `~/Games/<name>/release` and runs on any web host.
   If you change or rename the game afterwards, the tab says the release is older than the game until you make it again.
2. **Create the page on itch.io.** Do this once, at [itch.io/game/new](https://itch.io/game/new), with its kind set to HTML. Save it as a draft.
3. **Fill in the game page.** See below.
4. **Upload to itch.io.** Enter `username/game` and a version, and choose **Upload…**. The studio asks before it sends anything, and it uses [butler](https://itch.io/docs/butler/installing.html), which must be signed in. A new page stays a draft until you publish it on itch.io.

### The game page

1. Choose **Write the page**. Your coding agent writes the short text, description, genre and tags, and sets up scenes in the game for the pictures. The studio then takes one picture of each scene and makes a cover. If the game has no scenes yet, it uses the pictures from the last playtest.
2. Change anything you like. If you ask for a new draft later, the fields you changed keep your words until you choose the new ones. Pick up to five screenshots, put them in order, or add your own pictures.
3. Answer whether the words were written with AI. The rest of the AI disclosure comes from the studio's records.
4. Enter `username/game` and choose **Update the page…**. A separate browser window opens. The first time, sign in to itch.io there. The studio never sees your password.
5. Compare what is on itch.io now with what will replace it. Anything you wrote on itch.io yourself is kept unless you tick it. Then choose **Save to username/game**. The studio saves, reads the page again and tells you if something didn't stick, such as a tag itch.io doesn't accept.

The studio never changes the price or visibility, and never publishes the page. It adds screenshots but doesn't delete any: remove old ones on itch.io. Its standard theme hides screenshots on browser games, so look for them under **Edit theme** on the page.

If itch.io changes its form, nothing is saved, and **Fill it in by hand instead** gives you the same text and pictures.

To change the game's name, edit it at the top of the Release tab. A title drawn inside the game is part of the game, so ask for that in the chat.

## Make a Minecraft mod

The studio can also make mods for Minecraft: Java Edition, with the [Fabric](https://fabricmc.net) loader. The studio must run on Linux for this, see [install.md](install.md#make-minecraft-mods). You can play the mod on any computer that runs Minecraft: Java Edition.

The studio has its own guide for this, with what to click in Minecraft if you have never used mods. Choose **Open the guide** on the home page, or **Guide** in a mod.

1. **Describe it.** Choose **Minecraft mod, with Fabric** and say what the mod adds, what happens when the player uses it, and how they get it. The first time, the studio lists what it has to download and waits for you to agree.
2. **Look at the pictures.** Every version is tested on a Minecraft server and in the real game before you see it. The **Preview** tab shows pictures from that test. Ask for changes in the conversation, as with a game. A change that fails its tests is undone.
3. **Play it in the browser.** Choose **Play** on the Play tab. See [Play a mod in the studio](#play-a-mod-in-the-studio).
4. **Play it in your own Minecraft.** **Download the mod** on the Play tab gives you the tested file on the computer you are using. The tab also lists the Minecraft, Fabric loader and Fabric API versions it needs.

### Play a mod in the studio

The real game runs on the studio's computer, and the Play tab shows it with picture, sound, mouse and keyboard. You don't need Minecraft on the computer you sit at. The first time, the studio asks before it downloads the program that sends the picture, 48 MB.

- **Play.** Choose **Play**, wait about 15 seconds, and click the picture. Now the mouse belongs to the game. On a Mac, Control and a click is a right click.
- **Get the mouse back.** Press Escape. The game pauses. In full screen, hold Escape to leave. To go on, click the picture and choose **Back to Game**.
- **Change it while you play.** Ask in the conversation. You keep playing the old version until the new one has passed its tests. Then the game saves, restarts and puts you back in the same world.
- **The world.** Each mod has its own flat Creative world, with commands on. What you build stays. **Fresh world** deletes it after asking. When a version has fewer items or blocks than the one you played before, the world is copied first, because Minecraft drops what it doesn't know.
- **When it crashes,** the tab shows what the game says about it. **Ask the agent to fix it** sends that to the coding agent.

One mod can be played at a time, in one tab at a time. **Play here** moves the game to the tab you are in. The game saves and stops after ten minutes without a key or the mouse, and when the computer gets too hot. Don't make pictures with WanGP on the same computer while you play: together they overheated a DGX Spark.

From another computer, open the studio's secure address, the one that starts with `https`. Browsers don't give the mouse to a game on other pages. See [Use it from another computer](install.md#use-it-from-another-computer). Touch screens can't play.

What to know:

- The studio makes Fabric mods for one Minecraft version at a time. It doesn't make server plugins, NeoForge mods or add-ons for Bedrock Edition.
- New items and blocks can have their own pictures: see [Pictures for a mod](#pictures-for-a-mod). For creatures, worn armor, moving pictures and sounds, a mod uses Minecraft's own.
- Files you attach show the coding agent what you mean. They don't become part of the mod.
- A mod can do anything on a player's computer that the player can, and a coding agent wrote it. Play it yourself before you share it.
- Minecraft's [license](https://www.minecraft.net/en-us/eula) lets you share mods you made, but not sell them. Don't start a mod's name with Minecraft.

### Pictures for a mod

The coding agent uses Minecraft's own pictures where they fit. For an item or block that looks like nothing in the game, it lists a new picture on the **Assets** tab. Until that picture is made, the mod shows a checkered stand-in, so you can play it at once.

- **Make it.** WanGP or Higgsfield draws a large picture, and the studio turns it into pixel art with hard edges and at most 12 colors. Higgsfield costs credits, so nothing is sent before you choose **Make**, and the price is shown first.
- **Use my own file.** Any PNG picture works. One that already has the right size, such as 16×16, goes in without a changed pixel. The studio asks for its license.
- **Choose the size.** 16×16 is the size of Minecraft's own pictures. 32×32 shows more, and looks finer than the blocks around it. Changing the size uses the large picture again and costs nothing.
- **Decide about thin things.** When too little of a picture is left, such as a bow without its string, the studio holds it back. You can try 32×32, have a new picture made, or use it anyway.
- **Look at the seams.** A block is also shown three by three. The studio warns you when its edges don't fit together.

Every new picture is tested in the real game first, which takes one to three minutes. Pictures that arrive together are tested together. If the mod fails, it keeps the pictures it had. Earlier versions stay on the tab, and you can go back to any of them.

A release needs all its pictures, so the studio refuses one that still has a stand-in. Don't use AI-made pictures for the mod's icon or its page: Modrinth forbids them.

### Release a mod

On the Release tab of a mod:

1. Choose a license, and the name to put on it.
2. Ask in the conversation to add the new version to the changelog, such as "Add version 1.1.0 to the changelog, with what players will notice".
3. Enter the version and choose **Make the release**. The finished file is tested in the game once more, and that exact file is the one you can download or upload.

You can send the file to friends yourself, or upload it from the studio. You don't need a GitHub account or repository.

| | CurseForge | Modrinth |
| --- | --- | --- |
| Who can find the mod | Everyone, after CurseForge's people approve it | People with the link. Modrinth's [rules](https://modrinth.com/legal/rules) don't allow public pages for mods that AI wrote, and the studio's agent writes the code |
| Before the first upload | Create the project on [CurseForge](https://authors.curseforge.com), with a real description and pictures from the game | Create the project on [Modrinth](https://modrinth.com/dashboard/projects) and set its visibility to Unlisted |
| Your token | Make one under [API tokens](https://authors.curseforge.com/#/settings/api-tokens) | Make one under [personal access tokens](https://modrinth.com/settings/pats), with only these permissions: Read projects, Read versions and Create versions |
| The studio asks for | The project's number and name | The project's address |

Paste the tokens in **Settings**, **Minecraft mods**. The studio keeps them with its other secrets, never shows them again and never gives them to the coding agent.

Choose **Upload…** under a store. The studio shows the project, the version and the file, and sends nothing until you confirm.

- **CurseForge:** the approved file stays hidden until you release it there yourself, unless you untick that.
- **Modrinth:** the studio reads the project right before each upload, and sends nothing if the page is public or is asking to become public. It also lists which AI disclosures to tick there. Modrinth says AI-written mods can be unlisted "in most cases", so it may still refuse one.
- **No answer:** if the connection breaks off, the studio says it doesn't know whether the file arrived. Look on the store before you send it again.

The rules of both stores were last read on 2027-01-01.

## Tips

- Put the rules that make it tense into the description. Glowberry's "Carrying berries makes the fox glow, so greed makes it easier to see" became its main risk-and-reward rule.
- Ask for one change, then play it. Stacked requests are harder to check and to undo.
- Make the main character and the background first, turn on **Make others match this** on one of them, then make the rest.
- Before you sell a game, play a full round yourself and ask a few people who didn't make it to try it.
