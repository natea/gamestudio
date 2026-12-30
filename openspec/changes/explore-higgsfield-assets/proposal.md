# Proposal

## Why

Today every asset the studio makes comes from WanGP and Deepy Prime on a GPU machine the user runs, such as a DGX Spark. That works well for people who have one, but it shuts out everyone who doesn't, and the free open models it uses have a ceiling: characters drift between sprites, text in pictures is unreliable, and some looks (detailed key art, clean tileable textures, consistent character sheets) need several tries or can't be reached at all.

[Higgsfield](https://higgsfield.ai) runs current commercial image, video, 3D and audio models in the cloud, pay as you go. It offers a REST API ([docs](https://docs.higgsfield.ai/docs/llms.txt)), a CLI (`higgsfield`, signed in through the browser) and an MCP server, and it publishes agent skills, including game art recipes for spritesheets and tileable textures. As an optional second asset maker, it could let someone with no GPU make a game in the studio, and let someone with a GPU pick better pictures for the assets that need them.

This is an exploration. A time-boxed spike first answers whether Higgsfield's output, cost, terms and interfaces fit the studio's asset pipeline. Building the full integration waits on that answer.

## What Changes

- **Spike first, with a go/no-go.** Make the same handful of real assets from existing games with WanGP and with Higgsfield. Compare quality, time, cost and how each is licensed for selling a game. Try the API, the CLI and the MCP server. Write the findings into this change's design and decide whether to continue.
- If the spike says go:
  - Settings gets an **Asset maker** section. For pictures (images, sprites, textures) and optionally 3D models, the user picks **WanGP on your computer** (today's behaviour, the default) or **Higgsfield (paid, in the cloud)**. Music, sound effects and voices stay on WanGP unless the spike finds a reason to change that.
  - First-run setup offers Higgsfield as a way to start without a GPU machine, so a new user can make a game with Higgsfield alone.
  - The user signs in to Higgsfield themselves. Settings shows whether the studio is signed in, the account's balance, and how to fix a problem. The studio never asks for or stores the user's Higgsfield password.
  - Higgsfield is another render provider behind the studio's existing interface. Approvals, versions, "Use this", the license check and "Make again" work the same as with WanGP.
  - Cost is visible before money is spent. The approval button shows the estimated price ("Make 3 assets, about $0.40"), Settings has a spending limit per game, and the cost table shows dollars next to GPU time.
  - Only models whose commercial terms have been reviewed and added to the studio's model policy can be used. An unreviewed model is blocked, as it is with WanGP.
  - Results are downloaded into the game as soon as they finish, because Higgsfield deletes files after seven days.
  - Prompts and reference pictures leave the user's network when Higgsfield is chosen. Settings says so plainly.
- Docs: install.md gets an "Asset maker" section; make-a-game.md explains choosing a maker and what it costs.

## Capabilities

### New Capabilities
- `cloud-asset-maker`: choosing a paid cloud service instead of the user's own GPU to make picture and 3D assets, signing in, showing and limiting cost, keeping the license check, and treating what leaves the user's network clearly.

### Modified Capabilities
None. `openspec/specs/` is still empty because earlier changes aren't archived. The existing asset requirements (approval before making, versions, license check before release) keep holding when Higgsfield makes an asset; this change adds a second maker rather than changing them.

## Impact

- New package `packages/render-higgsfield`: a `RenderProvider` that submits, polls, cancels and downloads Higgsfield jobs, reports which model made each file, and handles 429 queue limits and moderation refusals.
- `packages/core`: asset routing by type to the chosen maker; cost estimates and a per-game spending limit; Higgsfield models in `policy/models.json` after review; local cutout and resize where WanGP's studio_bridge did them on the GPU machine.
- `apps/studio`: Asset maker settings, sign-in status and balance, first-run choice, price on the approval button, dollars in the cost table.
- New optional dependency: a Higgsfield account with credit, and either an API key from the Higgsfield console or the `higgsfield` CLI signed in. With Higgsfield off, nothing new is needed.
- Cost: paid per successful generation. Failed and moderated requests are not charged. Balance expires a year after purchase.
