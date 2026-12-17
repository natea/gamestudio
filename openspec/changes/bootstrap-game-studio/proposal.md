# Proposal

## Why

Mable (https://mable.gg) shows that people will describe a game in chat, get a playable build, and spend credits on art, sound and 3D. Open tools now cover the same ground: a gamedev skills pack teaches coding agents to build and playtest games, and WanGP's Deepy Prime agent produces images, 3D models, music, sound effects and voices on a GPU we control. No studio joins the two.

We want one that can be given away as a download, and that we can also use ourselves to make and release games.

## What Changes

- Add a free, downloadable studio that runs locally: describe a game in chat, play it beside the chat, keep refining it.
- Build game code with the user's own coding agent, guided by the [awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) pack (Apache-2.0).
- Generate game assets by sending jobs to Deepy Prime on a WanGP machine the user runs.
- Track the model and license behind every asset, and block a commercial release that contains assets we may not sell.
- Export web builds and publish to itch.io.
- Record the GPU time of every asset, so any later pricing rests on measured cost.

### Business model: what this change commits to

Both business models use the same studio. This change builds that shared part and charges for nothing.

| Path | Allowed by WanGP's license today? | Where it is handled |
| --- | --- | --- |
| We use the studio to make games and sell the games | Yes. Internal and studio use is free use (1.8, 5.3). | This change |
| Free studio, users connect their own WanGP | Yes, as a free integration that discloses WanGP (5.3d, 7.3). | This change |
| Free studio, users pay us to render on our WanGP | **No.** Paid hosted or API access needs a separate written license (5.2b, 5.2g, 7.2). | Later change, `add-paid-rendering`, after a license is signed |

Recommendation: make our own games first. It needs no permission, proves the asset pipeline, and produces the cost data needed to price rendering. Ask WanGP's author about a commercial license in parallel.

If no license can be agreed, paid rendering could still run permissively licensed models directly, without WanGP or Deepy. That means building our own orchestration, so it would be a separate proposal.

### Out of scope

- Payments, credits, accounts and hosted rendering.
- A public game portal, feed, remixing or player analytics like Mable's.
- Steam, mobile and console releases. Steam is the expected next change.
- Godot, Unity and Unreal projects.
- Multiplayer.
- Automatic skeletal rigging of 3D characters. Mable offers it. The WanGP docs describe only a 16-frame mesh animation without a skeleton.

## Capabilities

### New Capabilities

- `game-projects`: creating, storing, resuming and rolling back game projects on the user's machine.
- `game-building`: turning chat requests into a playable, tested game and previewing it safely.
- `render-hosts`: connecting the studio to a WanGP machine and reporting whether it can work.
- `asset-generation`: requesting, reviewing, importing and redoing assets made by Deepy Prime.
- `asset-licensing`: recording where each asset came from and deciding whether it can ship.
- `game-release`: exporting web builds and publishing them to itch.io with the right credits and disclosures.

### Modified Capabilities

None. This is the first change in the repository.

## Impact

- **New code**: a TypeScript/Bun studio and a small Python plugin for WanGP.
- **Dependencies**: the gamedev skills pack, Phaser, three.js, a headless browser, itch.io's `butler`, and a coding agent CLI the user installs.
- **Hardware**: asset generation needs a Windows or Linux machine with a supported GPU. WanGP's install guide does not cover running on a Mac, so Mac users connect to another machine. The studio and game building work without one.
- **Running costs**: users pay for their own coding agent usage and GPU.
- **Legal**: WanGP's license and each model's license shape what can be sold. Have a lawyer confirm our reading before the first commercial release.
