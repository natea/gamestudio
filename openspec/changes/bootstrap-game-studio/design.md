# Design

## Context

See proposal.md for motivation and business paths. Facts below were read on 2026-12-16 from WanGP `431c830` and the skills pack `70affc7`.

- **WanGP plugins can run Deepy jobs.** `self.deepy.run(...)` takes a prompt, media, standing instructions, a workspace and a resumable `session_dir`, and streams progress and output files (`docs/PLUGINS.md`, "Running Deepy Jobs"). It needs the WanGP web UI process running.
- **Deepy has one conversation at a time.** Jobs wait for Deepy and the generation queue to be idle, so one host handles one asset job at a time.
- **Plugins can serve a web app** from the WanGP server, behind its authentication (`register_web_app`).
- **WanGP also has an MCP server.** It exposes generation tools, not a way to hand work to Deepy Prime.
- **Deepy Prime can build whole web games itself.** WanGP marks this as in development. [Ten examples](https://wangp.ai/games/) exist, described as one-shot creations "with a few small manual fixes".
- **The skills pack has 82 skills plus a router**, including a build-and-playtest loop, Phaser, three.js, asset creation and itch.io publishing.

## Goals / Non-Goals

**Goals:**

- Keep the game code and the asset maker replaceable independently.
- Make the asset path safe for commercial games by default.
- Leave a clean place for hosted rendering without building any of it.

**Non-Goals:**

- Supporting several users on one WanGP host.
- Modifying or bundling WanGP.

## Architecture

```
 Studio (Bun, runs locally)                         WanGP machine (user's GPU)
 ┌──────────────────────────────────┐               ┌──────────────────────────┐
 │ Web UI: chat, preview, assets    │               │ WanGP web UI process     │
 │ Project store + git checkpoints  │  HTTPS/local  │  studio-bridge plugin    │
 │ Agent runner ── coding agent CLI │◄─────────────►│    └─ Deepy Prime jobs   │
 │   └─ gamedev skills (pinned)     │  jobs, events │         └─ image, 3D,    │
 │ Asset service ── RenderProvider  │  files        │            audio models  │
 │ License policy + release gate    │               └──────────────────────────┘
 └──────────────┬───────────────────┘
                └── web build ──► itch.io (butler)
```

Repository layout: `apps/studio` (server and UI), `packages/core` (projects, asset records, policy), `packages/agent-runner`, `packages/render-wangp`, `plugins/studio-bridge` (Python), `templates/{phaser,three}`.

## Decisions

### 1. A coding agent writes the game, Deepy Prime makes the assets

The user's coding agent builds and tests the code with the skills pack. Deepy Prime receives asset briefs only.

- *Alternative: Deepy Prime builds everything.* It is the shortest route to a demo, but the feature is in development, ties building to a GPU, and produces WanGP's own app format. We gave both the same brief: the coding agent's game was clearly better (`docs/spikes/builders.md`).
- *Alternative: the coding agent calls WanGP's MCP tools directly.* This loses Deepy Prime's planning, model choice and checking of intermediate results.

### 2. Reach Deepy Prime through a small WanGP plugin

`studio-bridge` uses the documented plugin job API and exposes five operations: health, submit, events, cancel and download. The bridge also does what Deepy can't: cutting out sprites with BiRefNet, resizing pictures, and trimming sound. Each asset job gets its own Deepy conversation, because in a shared one Deepy repeated an earlier wrong model choice against its instructions. Each job has a time limit, because Deepy sometimes starts rebuilding a result by hand.

The bridge stores jobs by a studio-supplied ID. Submitting the same ID again returns the existing job.

- *Alternative: call `/deepy_api/*`.* Those routes serve WanGP's own web app and are not documented as a public contract.
- *Alternative: use MCP.* It has retry-safe submission, but no Deepy Prime jobs. It remains a fallback if plugin jobs prove unreliable.

### 3. Use the user's installed coding agent

The studio runs a coding agent CLI as a child process behind an `AgentRunner` interface, starting with Claude Code. Users keep their own account, and we resell no model usage. A second adapter follows once the first is stable.

- *Alternative: ship our own agent with an API key.* It gives more control, but adds model costs and key handling to a free product.

Agents run with the project as their working directory, without host credentials in their environment. The studio, not the agent, submits asset jobs after the user approves them.

### 4. Web games first: Phaser for 2D, three.js for 3D

Both are covered by the skills pack and are the libraries Deepy's own game templates use. Web builds preview instantly, test in a headless browser and publish to itch.io. A desktop wrapper for Steam can reuse the same build.

- *Alternative: Godot.* It is better for larger games and the pack supports it well. It needs an editor install and a slower preview loop, so it comes later.

### 5. Assets are referenced by stable ID through a manifest

`assets/manifest.json` maps an ID such as `crate` to the current file, its versions, technical limits and provenance. Game code loads by ID. Placeholders use the same IDs, so swapping in a generated asset never edits code.

Project checkpoints are git commits. Large rejected takes stay in an ignored cache.

### 6. License policy is data, and is enforced on results

`packages/core/policy/models.json` holds each model's class, conditions, license link and review date. Jobs name the exact Deepy template to use for each picture, and which models are allowed. Instructions to an agent are not a guarantee, so the bridge also reports the settings saved with each output and the studio checks them before import.

`models.json` is the current list. This table is the starting classification it was checked against:

| Use | Model | Terms found | Start as |
| --- | --- | --- | --- |
| Images | Z-Image Turbo, TwinFlow Z-Image Turbo | Apache-2.0 | Allowed |
| Images | Qwen Image (original) | Apache-2.0 | Allowed |
| Images | Qwen Image 2.1 | Qwen Research License, non-commercial | Blocked |
| Images | FLUX.2 Klein 9B | Non-commercial license; full text is gated and unread | Blocked |
| Images | FLUX 3 | Commercial output under US$5M revenue, with content filters; full license is gated and unread | Not listed, so blocked |
| 3D shape | TRELLIS.2, TripoSG | MIT | Allowed |
| 3D texture | TRELLIS.2 Texture | MIT | Allowed |
| Image encoder inside TRELLIS.2 | DINOv3 | Meta DINOv3 License | Allowed; include the license if we redistribute it, military and export limits apply |
| 3D texture | SUPRA-Tex | Its material stage uses Qwen Image 2.1, non-commercial | Blocked |
| 3D | Hunyuan3D 2.1 | License and outputs exclude the EU, UK and South Korea | Blocked |
| 3D detail | Hi3D | Commercial use with a visible notice; full license unread | Not listed, so blocked |
| Music | ACE-Step 1.5 | MIT, model page says output can be used commercially | Allowed |
| Music | YuE2 | Weights are CC BY-NC 4.0 | Blocked |
| Sound effects | Stable Audio 3 | Stability lists it under its Community License: under US$1M revenue, registration required. The model page could not be opened. | Conditional |
| Voice | Qwen3-TTS | Apache-2.0 | Allowed |
| Cutouts | BiRefNet | MIT | Allowed |
| Cutouts | Bria RMBG-2.0 | CC BY-NC 4.0 | Blocked |

**WanGP's default 3D recipe is TRELLIS.2 with SUPRA-Tex, which is not commercially safe.** The studio must request TRELLIS.2 Texture explicitly.

### 7. `RenderProvider` is the only door to rendering

The asset service depends on one interface: health, submit, events, cancel and download. `render-wangp` is its only implementation. A future hosted or direct-model provider can be added without changing projects or the UI. No pricing fields are added now.

### 8. Preview on a separate origin

Games run in a sandboxed iframe from a different port, with a content policy that limits network access to the game's own files. Playtests run the same build under the same rules in headless Chrome, so a game that only works outside the preview fails its test. Chrome has no working switch for WebRTC, so a hostile game could send packets out; it has no studio data to send.

### 9. Distribution and license

Ship one executable per platform, built with Bun, that opens the studio in the browser. WanGP is installed separately by the user and is never bundled. License our code Apache-2.0, matching the skills pack.

## Risks / Trade-offs

- **[Paid rendering may never be licensed]** → Nothing here depends on it. Contact WanGP's author early. Direct use of permissive models is the fallback.
- **[Asset quality falls short with commercially safe models]** → Task 1.2 tests exactly those models before the studio is built. Stop and reassess if the results are not usable.
- **[One job at a time per host]** → Games are playable with placeholders while jobs run. Any hosted service would need several isolated hosts.
- **[WanGP changes quickly]** → Pin a tested version, check it on connect, and keep all WanGP code inside the bridge.
- **[No rigged 3D characters]** → Favor 2D characters, vehicles, props and code-driven motion. Revisit rigging as its own change.
- **[Deepy Prime ignores the model list]** → Results are checked and quarantined. It happened with every picture that followed a style, so requests now name the exact template and each job has its own conversation.
- **[Stores treat AI-heavy games as low quality]** → itch.io may treat mostly automated projects as spam. Release few games, each with real human direction.
- **[A coding agent runs commands on the user's machine]** → Keep the agent's own permission prompts on, limit it to the project folder, and checkpoint before each request.
- **[Skills pack is third-party instructions]** → Pin a commit, review updates before adopting them. Mable sponsors the pack, so check for promotional changes.

## Migration Plan

New repository, so there is nothing to migrate. Build in the order of tasks.md. Section 1 is a go or no-go gate for the rest.
