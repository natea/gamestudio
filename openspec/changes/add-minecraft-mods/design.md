# Design

## Context

Reasons are in proposal.md. What the code and the trial show:

- `Engine` is `"phaser" | "three"`, and `createProject` copies `templates/common` plus an engine folder. Both assume a web page with Vite. Build, playtest, preview and `exportRelease` do too.
- `runRequest` already takes its `build` and `playtest` checks as parameters, so the request, repair and checkpoint loop can serve mods as it is.
- `installGuidance` copies one vendored folder into every project. `scripts/vendor-skills.ts` pins one repository and hashes each file.
- `SecretStore` keeps keys in the keychain or in a file, as on the Spark.

The trial ran on the Spark on 2027-01-01 with Minecraft 26.4.1, Java 25, Fabric loader 0.20.1, Loom 1.20 and Fabric API 0.170.1:

- The agent finished Fox Whistle in one request: 577 seconds, two test runs, the first failed and it repaired that itself.
- One test run of a blank mod, server and client, took 76 seconds.
- The client test drew on the NVIDIA card through a virtual screen. Minecraft ships no Linux arm64 graphics libraries, and Loom replaced them by itself.
- Three things in the upstream skills were wrong for 26.4.1. They are corrected in `minecraft-fabric-26-4`.
- The user played Fox Whistle on a Mac and reported on 2027-01-01 that it worked.

## Goals / Non-Goals

**Goals:** the trial's setup inside the studio; one loader and one Minecraft version done well; releases without GitHub.

**Non-goals in this change:** NeoForge, multi-loader mods, server plugins, separate data packs or resource packs, running a server, WanGP art for mods, creating or editing store pages, GitHub Actions, and putting the mod into Minecraft automatically.

## Decisions

### 1. One change, with mod projects first
Skills and releases have nothing to work on until the studio can hold a mod. The alternative was a separate change for mod projects. The parts share one template and one Release tab, so they stay together, and the task groups can each land alone.

### 2. A project kind above the engine
`ProjectInfo` gets `kind: "web" | "minecraft"`, and a missing value means `"web"`, so old projects open unchanged. Each kind supplies its template, skills, build, test, preview and release. Adding `"fabric"` to `Engine` alone was rejected: about ten places would each need to know that one engine isn't a web page.

`templates/fabric` stands alone and doesn't use `templates/common`. It starts from Fox Whistle's blank first commit. Mods keep the trial's `bun run build` and `playtest` commands, so agent permissions don't change.

### 3. Tools live outside the projects
Java, the Gradle cache and the readable game code go in `~/.gamestudio/minecraft`, shared by all mods. Java is checked against a pinned hash. The game code is unpacked there from the files Gradle downloads (Loom's own copy for the chosen version), so agents can look names up. It is Mojang's code, so it never goes into a project, a release or the studio's own package. `eula` is never set; the tests pass without it.

Test runs keep the trial's limits (10 GB of memory, 6 processor cores, low priority) and run one at a time, since the Spark also runs WanGP.

An agent doesn't run Gradle itself. Its `build` and `playtest` commands ask the studio, which runs the job with the limits and answers in the project's `.studio/check` folder. The tests use the finished mod file, through Loom's production run tasks (Loom 1.20.2), so the file the user downloads is the file that was tested.

Measured on the Spark with an empty cache: setup took 144 seconds, with a blank mod built and passed in the game at the end, and a second run 49 seconds. About 1 GB is downloaded, and 1.5 GB of disk space was used. A broken recipe was refused in 15 seconds with the item's name, a mod without tests in 20 seconds, and code that doesn't compile in 5 seconds.

### 4. Vendor the 13 skills as a second pinned copy
`vendor/minecraft-skills`, from commit `24db50c199f6fb88c538c5685c514d5925ab3d13` (MIT, 628 KB), with its own `pin.json`. The vendoring script takes a list of sources. Copying from the trial folder was rejected because it has no hashes. Fetching them on first use was rejected because a changed upstream would reach agents unread.

All 13 go in every mod, as asked, including the six the studio can't test with. Their short descriptions cost a little of the agent's attention, and each says when not to use it. If agents start picking wrong ones, the list in `AGENTS.md` can be cut without removing files.

| Skill | In this change |
|---|---|
| `minecraft-modding`, `minecraft-testing` | Every mod |
| `minecraft-datapack`, `minecraft-resource-pack`, `minecraft-world-generation`, `minecraft-commands-scripting` | For the parts inside a mod: recipes, looks, worlds, commands |
| `minecraft-ci-release` | Version, changelog, license rules |
| `minecraft-imagegen` | Ideas only. Modrinth forbids AI pictures on a page |
| `minecraft-multiloader`, `minecraft-plugin-dev` | Advice only. The studio can't test the result |
| `minecraft-server-admin`, `minecraft-worldedit-ops`, `minecraft-essentials-ops` | For use in Claude Code on a server. The studio runs none |

### 5. Corrections are our own skill, one per Minecraft version
`skills/minecraft-fabric-26-4` sits outside `vendor/`, so a new pin never overwrites it. It follows the rule in `add-model-as-code`: a name clash stops the install. The mod's `CLAUDE.md` says to read it first.

All 13 skills were read at the pinned commit. None has hidden or hostile content. About 20 statements are wrong for 26.4.1, and `minecraft-fabric-26-4` corrects them. A new Minecraft version means a new corrections skill and template together. Old mods keep theirs.

Four mods were made from the guide's own examples on 2027-01-01, by Claude Code in the studio's code on a Mac, with building and testing on the Spark. All passed without a repair request from the studio. They shared one queue for the game, so the times include waiting.

| Mod | Time | Failed checks the agent repaired itself |
|---|---|---|
| Lantern charm (item) | 518 s | 0 |
| Cobweb to string, spider drops (recipe and loot) | 669 s | 2: an old item name, a wrong step in its own test |
| Glow lichen boulders (world feature) | 986 s | 3: an old method name, fluids that no longer exist, a patch placed in water |
| Fox whistle (item) | 974 s | 1: a game test that waited too long |

Each agent opened `minecraft-fabric-26-4`, and none opened one of the 13. The three outdated names are now corrected there too.

The guide's other buildable examples were then asked as changes to these mods: more tests (502 s), a soul lantern look (297 s), the changelog for 1.1.0 (199 s), a `/cobwebs` command (487 s), and a whistle with twice the distance that breaks after 50 uses (364 s). All passed. Releasing the charm as 1.1.0 took 50 seconds with its last test in the game, and 1.2.0 was refused because the changelog didn't name it.

Not checked yet: whether WanGP stays ready during a mod's tests. Its own heat guard stopped it at 07:18 UTC on 2027-01-01, before the first work for this change reached the Spark, and it hasn't run since. CurseForge's token page can't be opened by a script, so its link needs a person.

### 6. The guide is data, shown by the studio
One typed list holds the steps and one entry per skill: purpose, example, and `builds`, `advice` or `elsewhere`. The studio draws it as a page with its own styles. A test compares it with the vendored folders, so the two can't drift apart. Choosing an example fills the message box and sends nothing. Screenshots come from a real mod.

### 7. Send files directly, without GitHub
Checked on 2027-01-01:

| | Modrinth | CurseForge |
|---|---|---|
| Upload | `POST https://api.modrinth.com/v2/version` ([docs](https://docs.modrinth.com)) | `POST https://minecraft.curseforge.com/api/projects/{id}/upload-file` ([docs](https://support.curseforge.com/support/solutions/articles/9000197321-curseforge-upload-api)) |
| Sign-in | Personal token with chosen permissions | Personal token in `X-Api-Token` |
| Repository needed | No | No |
| Page | The user makes it once | The user makes it once. The upload docs describe no way to create one |
| Review | By Modrinth's moderators. Its help page says it can take weeks | By CurseForge's moderators |

`minecraft-ci-release` offers a GitHub workflow and two Gradle plugins (Minotaur, CurseForgeGradle). The studio uses neither:

- A GitHub workflow needs a repository, pushes and tokens stored there, for a user who may not code.
- The Gradle plugins would put the token in the same process as code an agent wrote.

The studio keeps what matters from the skill: version `1.1.0+26.4.1`, a `CHANGELOG.md` heading that must exist for the version, exactly one mod file, and Fabric API declared as required. A GitHub option can come later for users who want public source code.

### 8. Modrinth only when the page isn't public
Before each upload the studio reads the project's `status` and `requested_status`. It goes on only for `draft`, `private` or `unlisted`, and only if `requested_status` isn't `approved` or `archived`. Any other value, including one it doesn't know, stops the upload.

There is no "I wrote it myself" box. The studio knows its agent wrote the code, and a wrong tick could cost the user their account. Someone whose mod has a large human-made part can upload the same file by hand.

The project answer doesn't include the disclosures, so the studio lists the ones to tick (code always, text when the agent wrote any, assets from the records) and the user confirms.

### 9. CurseForge waits for the user
Uploads set `isMarkedForManualRelease` unless the user changes it. CurseForge's documented upload answer is only a file number, so the studio says "sent for review", never "released". Its rules ask for a real description and a changelog, and refuse many small low-effort projects. The Release tab shows these next to the upload.

### 10. Results can be unknown
An upload isn't safe to repeat, and both sites may have taken a file whose answer got lost. The studio records each attempt before sending. For Modrinth it can look for the version afterwards. For CurseForge it links to the files page.

### 11. Mods have no price plan
Read on 2027-01-01. Minecraft's [license](https://www.minecraft.net/en-us/eula) says mods "belong to you", and you can do what you want with them "as long as you don't sell them for money / try to make money from them and so long as you don't distribute Modded Versions of the game". The [usage guidelines](https://www.minecraft.net/en-us/usage-guidelines) say Minecraft's name may not be "the primary or dominant name or title" of something, and ask for this notice: "NOT AN OFFICIAL MINECRAFT [PRODUCT/SERVICE/EVENT/etc.]. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT". So the guide says a mod can't be sold and shouldn't start its name with Minecraft, and the studio shows the notice in its own settings.

The "Sell it / Never sell it" choice is hidden for mods, and they count as non-commercial. Rewards programs on both sites are the user's own affair. No AI models make assets for mods in this change, so no model license depends on it.

## Risks / Trade-offs

- [Modrinth refuses even unlisted mods; its help says "in most cases" they can be] → Say so before the upload and show the reason. CurseForge doesn't depend on it.
- [CurseForge adopts a similar rule] → The guide and Release tab keep the date of the last check. Task 5.1 checked both on 2027-01-01, and decisions 8 and 9 still hold.
- [Minecraft changes often: 26.4 and 26.4.1 came nine days apart] → Each mod is fixed to one version. Moving up is its own later change.
- [The 13 skills are young and partly wrong] → Corrections win, and every mod must pass in the real game.
- [A mod runs with the player's full access to their computer, and an agent wrote it] → The guide says so and tells users to share only what they have played. Isolation of builds stays with `explore-coop-sandbox`.
- [Linux only leaves out users on a Mac or Windows] → They can use a studio on a Linux computer, as with the Spark. The choice explains this.

## Migration Plan

Existing projects have no `kind` and stay web games. Nothing downloads until the first mod. To roll back, remove the Minecraft choice: mod folders stay on disk as ordinary Gradle projects that build without the studio. Fox Whistle is brought in as the first real project, as a copy; the trial folder stays until the user says it can go.

## Open Questions

- Which page text should the studio prepare for copying? The first real CurseForge upload will show what its form needs.
