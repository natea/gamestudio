---
name: minecraft-fabric-26-4
description: "Read this first for every change to this mod. Rules and corrections for Fabric mods on Minecraft 26.4.1, which win over every other Minecraft skill."
---
# Fabric on Minecraft 26.4.1

This mod is for Fabric, Minecraft 26.4.1 and Java 25, with Minecraft's own names (no Yarn names, no remapping). Where another skill disagrees with this one, this one is right.

## Look names up, never remember them

Minecraft's code changes every release, so what you remember is often wrong. The real code is on this computer, to read and never to change or copy into the mod:

- `{{CODE}}/minecraft/` is the game's code (`net/minecraft/...`) with its data files (`data/`, `assets/`). Copy how a vanilla item does it.
- `{{CODE}}/fabric-api/` is Fabric API's code.

Search there for `class Name` or the method name before you use it. If a name isn't there, it doesn't exist in this version.

## What you may not do, whatever a skill says

- Never accept Minecraft's license: no `eula = true`, `EULA: "TRUE"` or `eula.txt`. `minecraft-testing` shows it, and the tests pass without it.
- Don't run a skill's scripts, `./gradlew`, `git` or a server. Use `bun run build` and `playtest`.
- Don't add publishing plugins, GitHub workflows or store tokens, and never ask for a token. Game Studio releases the mod after the user confirms.
- From `minecraft-ci-release`, use only the version and changelog rules.
- Don't make pictures with an AI tool for the mod's page. Modrinth forbids them.

## Which skills fit this mod

- Items, blocks, recipes: `minecraft-modding`. Tests: `minecraft-testing`, Fabric parts only.
- Data files: `minecraft-datapack`, `minecraft-world-generation`. They go in `src/main/resources/data/<mod id>/`, without a `pack.mcmeta`.
- Models, names, sounds: `minecraft-resource-pack`. They go in `src/main/resources/assets/<mod id>/`.
- Commands: `minecraft-commands-scripting` for their syntax. Register a mod's command in Java.
- `minecraft-multiloader`, `minecraft-plugin-dev`, `minecraft-server-admin`, `minecraft-worldedit-ops` and `minecraft-essentials-ops` are not for this mod. Ignore everything about NeoForge, Forge, Quilt, Paper, Yarn and 1.21, and every file with `legacy`, `1.20` or `1.21` in its name.

## Corrections: code

- `SoundType` is gone. Use `net.minecraft.world.level.block.sounds.BlockSoundSets`.
- `ItemGroupEvents` is now `net.fabricmc.fabric.api.creativetab.v1.CreativeModeTabEvents`.
- `Registries.X` is only a key. Register into `BuiltInRegistries.X`. `SCREEN_HANDLER` is `MENU`.
- Blocks have no codec any more. Write a constructor, `createBlockStateDefinition`, `registerDefaultState` and `getStateForPlacement`, like `ObserverBlock`.
- `EntityRendererRegistry` is gone. Use `EntityRenderers.register(BuiltInClientRegistries.ENTITY_RENDERER, type, provider)`. For block entities, menus and particles, register into the matching registry of `BuiltInClientRegistries`.
- Command permission levels are in `net.minecraft.commands.CommandPermissionLevels`, used as `Commands.hasPermission(CommandPermissionLevels.LEVEL_GAMEMASTERS)`.
- Fuel and compost are item components: `DataComponents.COOKING_FUEL`, `BREWING_FUEL` and `COMPOSTABLE`.
- Network payloads: `PayloadTypeRegistry.serverboundPlay()` and `clientboundPlay()`. Handlers already run on the right thread.
- Coloured items and blocks are one collection: `Items.WOOL.white()`, not `Items.WHITE_WOOL`. `WHITE_TULIP` and other flowers keep their names.
- `getUncachedNoiseBiome` is gone. Use `level.getUncachedBiome(x, y, z)` with block positions, not quarters of them.
- Client code goes in `src/client/java`, not in `src/main/java/.../client`.

## Corrections: data files

- Always write the mod's id in front: a name without one means `minecraft:`.
- Loot tables: `"condition": { "type": "minecraft:survives_explosion" }`, not a `conditions` list with `condition` inside. Functions go in `"modifier"`, each with a `"type"`. Advancement criteria still use `conditions`.
- `time_check` needs a clock: `{ "type": "minecraft:time_check", "clock": "minecraft:overworld", "period": 24000, "value": { "min": 0, "max": 12000 } }`.
- Entity predicates have no `inventory`. Use `"slots": { "container.*": { "items": "minecraft:diamond" } }`.
- World features are in `data/<id>/worldgen/feature/`, with the fields at the root and a block state as `"minecraft:emerald_ore"` or `{ "id": ..., "properties": ... }`. There is no `configured_feature` folder, `config` or `state.Name`.
- A feature placed in biomes needs `rarity_filter`, `in_square`, `heightmap` and `biome` before `count`. Copy `patch_berry_common`, not `patch_berry_bush`.
- There are only the fluids `minecraft:water` and `minecraft:lava`. `flowing_water` or `flowing_lava` in a file stops the game from starting.
- Add a feature to biomes with `BiomeModifications.addFeature` or a file in `data/<id>/fabric/biome_modifier/` of type `fabric:add_features`.
- Biome colours and spawns are `attributes`. Dimension types have `attributes`, `timelines`, `default_clock` and `has_ender_dragon_fight`.
- Armour looks are in `assets/<id>/equipment/<name>.json`. Copy `diamond.json`, which also has a `humanoid_baby` layer.
- World features, biomes, enchantments and damage types change only after a world restart, not with `/reload`.
- Commands: `below_name`, not `belowname`. `store result entity` can't change a player.

## Tests

- Server tests: `src/gametest/java`, entrypoint `fabric-gametest`, annotation `net.fabricmc.fabric.api.gametest.v1.GameTest`. It names a structure with `structure`, not `template`.
- Client tests: same source set, entrypoint `fabric-client-gametest`, interface `net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest`. `TestSingleplayerContext.getConnection()` gives the client and server levels and `waitForChunksRender()`.
- Test what the player would notice, including when nothing should happen. Never weaken a test to make it pass.
- The game only logs a file it can't read and carries on without it. `playtest` reports these as problems.
