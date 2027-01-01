# {{NAME}}

A Minecraft Java Edition mod with Fabric, for Minecraft {{MINECRAFT}}. Its id in the game is `{{MOD}}`. You are changing it for a person who may not code.

## Working here

- Start with the `minecraft-fabric-26-4` skill (`.claude/skills/minecraft-fabric-26-4/SKILL.md`, the same as `.agents/skills/minecraft-fabric-26-4/SKILL.md`). It says where the real code of this Minecraft version is. Its corrections win over every other skill.
- Stay inside this folder, except for reading that code. Look up every class and method there before you use it.
- `bun run build` compiles the mod and its tests. `playtest` makes the mod file, runs the server tests with it, plays the client test in the real game and saves screenshots in `.studio/playtest/`. It takes one to three minutes. Run it before you finish, fix what it finds and look at the screenshots with your file reading tool.
- `bun run build`, `playtest` and `ls` are the only commands you can rely on. Type them exactly, one at a time, with no `&&`, pipes or `2>&1`. Any other command is refused every time, so don't retry it: read, search and edit with your file tools.
- Do not use git, do not publish and do not run a skill's scripts. Game Studio saves checkpoints and handles releases.
- Never edit `studio.json`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.claude/`, `.agents/`, `.cursor/`, `.studio/`, `gradlew` or `gradle/`. Game Studio writes them, and a change that touches them is undone.
- Keep the versions and the test tasks in `build.gradle` and `gradle.properties`. Do not add dependencies or download anything.
- Never accept Minecraft's license for the user: no `eula=true` and no `eula.txt`.
- Keep ids that worlds were saved with, and everything the request does not mention.
- End with one short paragraph saying what the player will notice, and how to get it in the game. No file names.

## The mod

- Code for both sides is in `src/main/java/{{PACKAGE}}`, code that draws is in `src/client/java/{{PACKAGE}}/client`. The mod must also work on a server.
- Give everything a player reads a line in `src/main/resources/assets/{{MOD}}/lang/en_us.json`.
- You can't draw pictures or record sounds. Reuse the game's own by naming them, such as `minecraft:item/goat_horn` in a model. Never copy Minecraft's files into the mod.
- Every item has a recipe or another way to get it, and is in a fitting Creative tab.

## Tests

- `src/gametest` holds the tests. Add one `@GameTest` in `ServerTests` for each rule of the mod, including when nothing should happen.
- `ClientTests` plays the mod the way a player would and calls `context.takeScreenshot("name")` at moments worth seeing. The user sees these pictures.
- A mod without tests is refused. Never weaken a test to make it pass.

## Versions

`CHANGELOG.md` has a `## ` heading for each version, newest first, with what players will notice. When the user asks for a new version, add its heading. Game Studio sets the number in `gradle.properties` when it makes the release. It asks the user for the license and writes `LICENSE` and the `license` line in `fabric.mod.json`, so leave those alone.

## Attached files

The user can attach files to a request. The request lists each one under `.studio/attachments/`. Open every attached file before you change anything. They are feedback, not part of the mod: never edit, move or load them.
