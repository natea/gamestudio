# Product

<!-- impeccable:product-schema 1 -->

Inferred from the repository (README.md, docs/install.md, docs/make-a-game.md) and the brief for the landing page. No interview was run; facts marked (inferred) need the owner's confirmation.

## Platform

web

## Stack

The studio itself: Bun, TypeScript, a local server with a browser page. The landing page in `site/` is plain static HTML and CSS with no build step, served from GitHub Pages at a subpath (from the brief).

## Users

People who want to make small web games by describing them, and who run (or are willing to run) their own graphics hardware for art and sound. They already use a terminal coding agent such as Claude Code, Codex, OpenCode, Gemini CLI or Grok Build. (inferred)

## Product Purpose

Describe a game in a chat, play it minutes later, then give it real art and sound made on your own graphics card. The studio keeps every version, checks model licenses against the plan (sell it or never sell it), and releases to itch.io.

## Positioning

A local studio, not a hosted service: the coding agent runs on your computer with your account, and WanGP with Deepy Prime makes pictures, sprites, 3D models, music and voices on hardware you run. Every version is playtested in a browser and kept. A release that contains a file you may not sell is blocked.

## Operating Context

- Coding agents: Claude Code (tested most), Codex, OpenCode, Gemini CLI (not yet run end to end), Grok Build.
- Engines: Phaser for 2D, three.js for 3D.
- Guides: the awesome-gamedev-agent-skills pack, pinned in `vendor/gamedev-skills`.
- Art and sound: WanGP with Deepy Prime via the `studio_bridge` plugin; the reference machine is an NVIDIA DGX Spark.
- Tabs in the studio: Play, Assets, History, Release.

## Capabilities and Constraints

- Builds web games, saves each change as a version, can go back to any version.
- Placeholders stand in for art until WanGP is connected.
- License policy lives in `packages/core/policy/models.json` (allowed, conditional, blocked).
- Release builds a web folder and uploads to itch.io with butler, asking first.
- The macOS program is not signed by Apple yet.

## Brand Commitments

- Voice: plain words, short sentences, no em dashes, no hype or claims the repo cannot back.
- WanGP is a separate project; its author did not make or endorse Game Studio. Say so wherever WanGP is credited.
- License: Apache-2.0.

## Evidence on Hand

- Studio screenshots: `docs/images/make-a-game/{home,play,assets,history,release}.png`.
- Games: Glowberry (https://nateaune.itch.io/glowberry, `docs/media/glowberry/`), Spellchess (https://nateaune.itch.io/spellchess, `docs/media/spellchess/`).
- Explainer video and architecture diagram: being produced in `docs/media/`.
- No testimonials, user counts, benchmarks or prices exist. Do not invent them.

## Product Principles

1. Your machine, your account: nothing is hosted for you.
2. Every version is kept and can be returned to.
3. Licenses are checked before anything is sold.
4. Credit the projects the studio stands on, by name.
