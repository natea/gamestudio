# Tasks

## 1. Check the ground

- [x] 1.1 Have the user start Fox Whistle on a Mac from the "Game Studio mods" installation. Verify: the whistle is in the Creative inventory and calls a fox; record the result in design.md, and stop here if it doesn't load
- [x] 1.2 Read all 13 skills and their scripts at the pinned commit, and try the examples the guide will use on 26.4.1. Verify: each new error found is in `minecraft-fabric-26-4`, and the corrected examples build
- [x] 1.3 Read Minecraft's license and usage guidelines on minecraft.net. Verify: design.md quotes what they say about selling and naming mods, and the guide's words match

## 2. Mod projects

- [x] 2.1 Add `kind` to projects, with its own template, skills, build, test and release. Verify: the current tests pass unchanged, and a project without `kind` opens as a web game
- [x] 2.2 Add `templates/fabric` from the trial's blank mod. Verify: a new mod builds and passes its tests, and holds no Minecraft code
- [x] 2.3 Set up the tools after the user agrees, with pinned downloads, and refuse clearly on unsupported computers. Verify: tests for no consent, a wrong hash, a full disk and an interrupted download; one real setup on the Spark
- [ ] 2.4 Run a mod's build, server tests and client test with limits, one at a time. Verify: on the Spark a blank mod passes, a broken recipe fails with a message the agent can use, a mod without tests is refused, and WanGP stays ready
- [x] 2.5 Add the Minecraft choice to the home page, and the Play tab with screenshots, download and install steps. Verify: studio tests for each `minecraft-projects` scenario, and the downloaded file has the same hash on another computer
- [x] 2.6 Describe mods in `docs/make-a-game.md`, `docs/install.md` and `docs/run-as-a-service.md`. Verify: follow them with a clean settings folder

## 3. Skills

- [x] 3.1 Let `scripts/vendor-skills.ts` handle two sources, and add the 13 skills with license and hashes. Verify: the vendor test covers both, and a changed file fails by name
- [x] 3.2 Add `skills/minecraft-fabric-26-4` and install the right skills by kind. Verify: tests that a mod has 14 skills and no web game skill, a web game has none of the 14, and a name clash stops the install
- [x] 3.3 Ship them in the packaged program, with the notices and the skills list on the site. Verify: the packaged studio makes a mod with its network off up to the tool setup, and its notices name the source
- [x] 3.4 Ask the agent for three mods: an item, a recipe with a loot change, and a small world feature. Verify: each passes its tests; record which skills were opened and how many repairs were needed

## 4. Guide

- [x] 4.1 Write the steps and the 13 skill entries as data. Verify: a test fails when a vendored skill has no entry, and every example marked as buildable was made once and passed
- [x] 4.2 Build the guide page, opened from home and from a mod, with examples that fill the message box. Verify: studio tests for each `minecraft-tutorial` scenario, and screenshots at desktop and phone widths
- [ ] 4.3 Have someone who hasn't used mods follow it from idea to playing. Verify: they finish without help, or the steps where they stopped are rewritten

## 5. Release

- [x] 5.1 Read both sites' rules and upload docs again. Verify: design.md and the guide carry the new date, and decisions 8 and 9 still hold or are corrected
- [x] 5.2 Make the release: version, changelog, license, one tested file. Verify: tests for a missing changelog entry, no license, two mod files, a failing test, and a mod changed afterwards
- [x] 5.3 Keep two tokens in the secret store, with removal. Verify: tests that no token appears in settings, logs, a project, or the environment of an agent or a build
- [x] 5.4 Upload to Modrinth. Verify: tests against a stand-in for each project status, including an unknown one, a refusal, and a lost answer; no test reaches the real site
- [x] 5.5 Upload to CurseForge. Verify: the same tests, plus the manual release default and the Fabric API requirement in what is sent
- [x] 5.6 Build a mod's Release tab with both sites, the confirmation and the disclosures. Verify: studio tests for each `mod-release` scenario, and screenshots at desktop and phone widths
- [ ] 5.7 Explain tokens, pages and reviews in `docs/make-a-game.md`. Verify: each link opens the page it names

## 6. Real run

- [ ] 6.1 Make a mod in the studio on the Spark and play it on a Mac. Verify: it runs there, and the web game tests still pass
- [ ] 6.2 With the user's own pages, tokens and go-ahead, upload it to an unlisted Modrinth project and to CurseForge with manual release. Verify: both sites show the right version, Minecraft version and Fabric API requirement, and nothing is public
