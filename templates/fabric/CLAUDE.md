# {{NAME}}

A Minecraft Java Edition mod with Fabric, for Minecraft {{MINECRAFT}}. Its id in the game is `{{MOD}}`. You are changing it for a person who may not code.

## Working here

- Start with the `minecraft-fabric-26-4` skill (`.claude/skills/minecraft-fabric-26-4/SKILL.md`, the same as `.agents/skills/minecraft-fabric-26-4/SKILL.md`). It says where the real code of this Minecraft version is. Its corrections win over every other skill.
- Stay inside this folder, except for reading that code. Look up every class and method there before you use it.
- `bun run build` compiles the mod and its tests. `playtest` makes the mod file, runs the server tests with it, plays the client test in the real game and saves screenshots in `.studio/playtest/`. It takes one to three minutes. Run it before you finish, fix what it finds and look at the screenshots with your file reading tool.
- `bun run build`, `playtest` and `ls` are the only commands you can rely on. Type them exactly, one at a time, with no `&&`, pipes or `2>&1`. Any other command is refused every time, so don't retry it: read, search and edit with your file tools.
- Do not use git, do not publish and do not run a skill's scripts. Game Studio saves checkpoints and handles releases.
- Never edit `studio.json`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.claude/`, `.agents/`, `.cursor/`, `.studio/`, `gradlew`, `gradle/`, `assets/manifest.json` or `assets/versions/`. Game Studio writes them, and a change that touches them is undone.
- Keep the versions and the test tasks in `build.gradle` and `gradle.properties`. Do not add dependencies or download anything.
- Never accept Minecraft's license for the user: no `eula=true` and no `eula.txt`.
- Keep ids that worlds were saved with, and everything the request does not mention.
- End with one short paragraph saying what the player will notice, and how to get it in the game. No file names.

## The mod

- Code for both sides is in `src/main/java/{{PACKAGE}}`, code that draws is in `src/client/java/{{PACKAGE}}/client`. The mod must also work on a server.
- Give everything a player reads a line in `src/main/resources/assets/{{MOD}}/lang/en_us.json`.
- Reuse the game's own pictures and sounds where they fit, by naming them, such as `minecraft:item/goat_horn` in a model. For an item or block that looks like nothing in Minecraft, plan a new picture (see below). Never copy Minecraft's files into the mod.
- Every item has a recipe or another way to get it, and is in a fitting Creative tab.

## New pictures

You can't draw. Game Studio has item and block pictures made, and the user decides about each one. List what the mod needs in `assets/plan.json`, the whole list every time:
`[{ "id": "ruby-sword", "use": { "kind": "item", "name": "ruby_sword" }, "purpose": "The ruby sword, in the hand and the inventory", "description": "A short broad sword with a thick red crystal blade and a dark wooden grip" }]`

- Plan only what Minecraft has nothing fitting for. Each picture may cost the user money.
- `kind` is `item` for a thing cut out from its background, or `block` for one solid face of a block that fills its square. Plan one picture for each face that looks different. `name` uses lowercase letters, numbers and underscores, and no two pictures share one.
- Name the picture in the model as `{{MOD}}:item/ruby_sword` or `{{MOD}}:block/ruby_ore`. `playtest` puts a checkered stand-in at `src/main/resources/assets/{{MOD}}/textures/`, so the mod works at once. Don't make, change or wait for those files. The checkered look in screenshots is right until the picture is made.
- Describe one bold, chunky thing with thick shapes and few colors, because it is shown at 16×16 pixels. Thin strings, small marks and writing disappear. Leave out the background, size and style.
- To drop a picture, take it out of the models and the list.
- There are no new pictures for creatures, armor as it is worn, animations, see-through blocks such as flowers and glass, menus or the mod's icon, and no new sounds. Use one of Minecraft's own and tell the user that you did.
- In your last paragraph, say which pictures wait on the Assets tab.

## Asking for a new version of a picture

When the user wants one of these pictures to look different, write `assets/redo.json`:
`[{ "id": "ruby-sword", "note": "A wider blade, in a deeper red", "references": [".studio/attachments/<file>"] }]`

- `id` is a picture in the list. `note` says what to change, in a sentence the picture maker can act on. Add `"description"` with the full new description when it should change for good.
- `references` is optional: pictures attached to this request that show what the user wants.
- Game Studio reads the file after your change passes its test, then deletes it.

## Tests

- `src/gametest` holds the tests. Add one `@GameTest` in `ServerTests` for each rule of the mod, including when nothing should happen.
- `ClientTests` plays the mod the way a player would and calls `context.takeScreenshot("name")` at moments worth seeing. The user sees these pictures.
- A mod without tests is refused. Never weaken a test to make it pass.

## Versions

`CHANGELOG.md` has a `## ` heading for each version, newest first, with what players will notice. When the user asks for a new version, add its heading. Game Studio sets the number in `gradle.properties` when it makes the release. It asks the user for the license and writes `LICENSE` and the `license` line in `fabric.mod.json`, so leave those alone.

## Attached files

The user can attach files to a request. The request lists each one under `.studio/attachments/`. Open every attached file before you change anything. They are feedback, not part of the mod: never edit, move or load them. If the user wants one used as an item's or block's picture, plan that picture and tell them to choose "Use my own file" for it on the Assets tab.
