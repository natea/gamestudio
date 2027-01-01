# Design

## Context

Assets reach a game through one interface, `RenderProvider` in `packages/core/src/render.ts` (health, submit, events, cancel, download). WanGP is the only provider, in `packages/render-wangp`, talking to the studio_bridge plugin on the GPU machine. Each finished file carries the models that made it, and `packages/core/src/policy.ts` checks those against `policy/models.json` before a game can be sold. Finishing steps (cutout, resize, audio trim) currently run on the GPU machine inside studio_bridge.

Higgsfield is asynchronous like WanGP: submit, get a `request_id`, poll `status_url` (or a webhook), download from an output URL that expires seven days after the request finishes. It is reached three ways:

| Way | Sign-in | Fits the studio? |
| - | - | - |
| REST API, `https://api.higgsfield.ai` | API key ID and secret from console.higgsfield.ai, sent as `Authorization: Key id:secret` | Closest match to `RenderProvider`: estimate, submit, status, cancel, delete. Needs the user to create a key and fund an API balance. |
| CLI, `higgsfield` | Browser OAuth (`higgsfield auth login`), the user's web account and credits | No key to copy. The studio would run it as a program with `--json`, like butler. Whether its credits and models match the API's is a spike question. |
| MCP server | The user's Higgsfield account | Made for agents. It would let the coding agent make assets directly, outside the studio's approval and license steps, so it is a poor fit for the studio's own pipeline. Worth knowing for the agent's own use. |

The vendored game-visuals skill covers how a game should look, not where art comes from. Higgsfield's own skills (`higgsfield-generate`, and the game art references in `higgsfield-websites`) describe recipes worth borrowing: a style formula repeated in every prompt, `gpt_image_2` for seamless tiles followed by a deterministic palette and seam fix, and 2D and 3D animation pipelines.

## Goals / Non-Goals

**Goals:**
- Someone with no GPU machine can make a game with assets from Higgsfield alone.
- Someone with WanGP can send pictures, and optionally 3D models, to Higgsfield and keep audio on WanGP.
- Money is never spent without the user seeing the price first, and a limit stops runaway spending.
- The license check is as strict for Higgsfield models as for WanGP models.

**Non-Goals:**
- Video assets or trailers. Games don't use video today.
- Letting the coding agent call Higgsfield directly, through the MCP server or the CLI, without going through the studio's approval and license steps.
- Higgsfield's website and game hosting (`higgsfield website`). The studio builds and publishes games itself.
- Replacing WanGP. It stays the default and the free option.

## Decisions

1. **Higgsfield is a `RenderProvider`, chosen per asset type.** Nothing above the provider interface learns about Higgsfield, the same rule that keeps WanGP behind it. A small router in core sends images, sprites and textures (and 3D, if the spike says so) to the chosen maker. Alternative: a switch for the whole studio. Rejected because audio quality from WanGP is already good, and mixing lets a GPU owner pay only where it helps.

2. **The spike picks API or CLI; MCP is out for the pipeline.** API is the clean server-to-server path; CLI saves the user from creating a key and may use the credits they already have. The spike tests both with the same assets. The MCP server stays an agent tool, not a studio path, because the studio must approve and license-check each asset before it enters a game.

3. **Credentials stay with the studio.** An API key is stored like the link key: in `~/.gamestudio`, mode 600, never in a project folder, never in the coding agent's environment, never on a page. With the CLI, the studio relies on the CLI's own stored sign-in and never reads its token.

4. **Estimate, then confirm.** Before submitting, the studio asks Higgsfield's estimate endpoint (or the CLI's `generate cost`) for each asset and shows the total on the approval button. A per-game limit, set in Settings, refuses a submission that would cross it. Each job's actual charge is recorded next to its GPU seconds.

5. **Model terms are reviewed one by one.** Every Higgsfield model the studio may use gets a `policy/models.json` entry with its license or terms link, class and any conditions, like the WanGP entries. The provider reports the exact model and version in each file's `models`. A model with no entry is blocked.

6. **Download immediately; delete on request.** The provider downloads outputs as soon as a job completes and keeps them as asset versions. It sends `Hf-Expires-After` with the shortest retention that still covers a retry, so prompts and pictures don't sit on Higgsfield's servers longer than needed.

7. **Finishing moves to the studio for Higgsfield assets.** Cutout and resize run locally (or through a Higgsfield background-removal model, if the spike finds one good enough), so a Higgsfield sprite comes out like a WanGP one.

## Risks / Trade-offs

- **Commercial terms are unclear per model.** The API docs don't state output ownership. → The spike reads Higgsfield's terms and each candidate model's terms, and only models that allow selling a game go in the policy.
- **Cost surprises.** → Estimates before every submission, a per-game limit, and failed and moderated jobs are free on Higgsfield's side.
- **Privacy.** Prompts and reference pictures (including user attachments) go to a third party. → Settings says so, and nothing is sent until the user picks Higgsfield.
- **Moderation refusals** (`nsfw` status) on harmless game art, such as violence in a fighting game. → Show the refusal plainly on the asset and offer "Make again" with WanGP.
- **Rate and queue limits** (429 with `Retry-After`). → Respect `Retry-After`, keep submissions to the account's concurrency, use idempotency keys so a retry never double-charges.
- **CLI drift.** The CLI updates often (1.2.5 at the time of writing). → Pin a tested version range, as with WanGP, and warn on an untested one.

## Spike questions

1. Quality: for the same prompts, how do Higgsfield and WanGP compare on a transparent character sprite, a tileable ground texture, a portrait with consistent identity across two poses, and a title screen with text?
2. Time and cost per asset, and whether estimates match charges.
3. API or CLI: do both reach the same models and credits? Does the CLI's `--json` output give request ids, status and model names the provider needs?
4. Which models allow selling a game with their output, under which terms and conditions?
5. Can Higgsfield remove backgrounds well enough for sprites, or must the studio cut out locally?
6. 3D: are its GLB models usable in three.js games at web sizes?
7. What does a full asset list for one existing game (for example Glowberry) cost?

## Spike findings (2026-12-22)

Everything is in `spike/`. `assets.ts` lists the four assets, which are based on Glowberry's real ones and use its style reference (fox v1). `wangp.ts` makes them with the studio's own `buildRequest` and `WanGPProvider`. `higgsfield.ts` sends the same prompt text and the same reference pictures to the Higgsfield CLI. `three-d.ts` makes the 3D crate. `sheet/` holds the side-by-side pictures, and `3d/viewer.html` loads every crate in three.js. Higgsfield ran on CLI 1.2.5 with a Plus account. WanGP was 21.33 on a DGX Spark (GB10). Credits are converted at the Plus monthly rate of $0.049 per credit.

### 1. Quality

| Asset | WanGP (Qwen Edit 2511 + BiRefNet) | GPT Image 2.6 | Nano Banana 3 | Seedream 5.5 |
| - | - | - | - | - |
| Transparent sprite (`sheet/fox.png`) | Good. Cut out afterwards. | Good. Transparent straight from the model. | Good. Transparent from the model. | Good. Transparent from the model. |
| Tileable ground (`sheet/tiling.png`, 2×2) | **Not seamless.** It has dark edges, so each tile shows. | **Seamless**, calm, reads as ground. Best. | Seamless but busy (repeating mounds). | **Not tileable**, and drawn as a scene instead of from above. |
| Same fox, second pose (`sheet/fox-sitting.png`) | Lost the fox's identity: the body turned teal from the style reference. | **Kept identity**: same orange fox and face. Best. | Body turned teal, like WanGP. | Kept identity, but **ignored transparency** (white background). |
| Title with "Glowberry" (`sheet/title-screen.png`) | **Misspelled** ("Glow-BeR-R-y"). | Spelled right. | Spelled right. | Spelled right. |

The studio's picture prompt says "No text", so the title screen needed that line changed. A Higgsfield maker would need a "text allowed" case for title and UI art.

### 2. Time and cost per asset

| Maker | Time per picture | Price per picture | Estimate = charge? |
| - | - | - | - |
| WanGP on the Spark | 52–112 s of GPU time | $0 (your own electricity) | n/a |
| GPT Image 2.6 | 25–70 s | 0.75 cr ≈ $0.037 | Yes, all 4 |
| Nano Banana 3 | 19–50 s | 0.5 cr ≈ $0.025 | Yes, all 4 |
| Seedream 5.5 | 37–48 s | 1.5 cr ≈ $0.074 | Yes, all 4 |
| Image Background Remover | 23 s | 1 cr ≈ $0.049 | Yes |

The whole spike cost 105.5 credits (≈ $5.20). The balance dropped from 1000 to 894.5, which is exactly the sum of the estimates. GPT Image 2.6 runs at `quality: low` unless told otherwise.

### 3. API or CLI

- **The CLI reaches every model this spike wanted.** Its `--json` output gives the job id, `status`, `job_type`, the params sent and `result_url`. It also gives `min_result_url`, a 600 px preview: download `result_url`, not that one. The model name is the `job_type`. Only GPT Image adds an internal name (`params.model: aurora-img-alpha`), and no output carries a version number. `generate cost` gives an exact estimate, and `account status` gives the balance.
- **The REST API's catalog is much smaller**, according to docs.higgsfield.ai. It has Soul, Muse, Recraft, Ideogram, Grok and Z-Image Turbo. It does **not** list GPT Image 2.6, Nano Banana 3, Seedream 5.5, the background remover or any 3D model. It bills from a separate dollar balance, not plan credits. It does have what the CLI lacks: an `Idempotency-Key` header, `Hf-Expires-After`, `DELETE /requests/{id}`, and clear `nsfw` and `429 account_queue_full` responses.
- **With a real key (2026-12-23), `spike/rest.ts`:** the key works. `Authorization: Key id:secret` passes, and `POST /estimate/meta/muse-image-2.0/text-to-image` returns `{"credits":"0.160","usd":"0.010"}` with a 50% discount shown. Submitting returns **403 `not_enough_credits`**: the API balance is separate from the Plus plan's credits and is empty. Muse Image 2.0 text to image takes no picture, so the style reference can't be attached. The pictures, the idempotency check and `Hf-Expires-After` wait for the API balance to be funded.
- **Key format:** the console gives one `id:secret` string. The studio stores it as one value in `~/.gamestudio/higgsfield-key`, mode 600.
- **What follows:** build the provider on the CLI. The CLI has no idempotency key, so the provider must record the job id before it waits. A retry then polls that id instead of submitting again. Decision 6 (`Hf-Expires-After`) can't be done through the CLI. Download at once, and accept Higgsfield's default retention.

### 4. Terms for selling a game

Higgsfield's [Terms of Use](https://higgsfield.ai/terms-of-use-agreement) (updated 2026-12-16) say in §4.4: "Company does not claim ownership of any of your Inputs or Outputs, nor does it restrict your commercial use of Outputs." Higgsfield's own pricing blog says the Free plan has no commercial use, so assets you sell should come from a paid plan. **Higgsfield may train on your inputs and outputs unless you are on Enterprise** (§16.5), so the privacy note in Settings must say so.

| Model | Selling a game with output | Conditions | Verdict |
| - | - | - | - |
| GPT Image 2.6 (OpenAI) | Yes. The customer owns the output. | Don't train competing models. | Allow |
| Nano Banana 3 / Pro (Google) | Yes. Google claims no ownership. | Invisible SynthID watermark. "Nano Banana 3" as a separate model is unverified. | Allow |
| Z-Image (Alibaba) | Yes. Apache-2.0. | none | Allow |
| Seedream 5.5 (ByteDance) | **Unclear.** The Playground terms say "non-commercial"; the API terms couldn't be read. | — | Block |
| Rodin Gen-2.5 (Deemos) | Yes on paid plans. | Deemos may use prompts and outputs to improve its service. Which tier Higgsfield counts as is unverified. | Allow with a condition the user confirms |
| Meshy 7.1 | Yes on paid plans. The free plan is CC BY 4.0, Meshy-owned. | Which tier Higgsfield counts as is unverified. | Allow with a condition the user confirms |
| Hunyuan 3D 3.6 (Tencent) | Unclear for the hosted 3.x. The 2.1 license excludes the EU, UK and South Korea. | Territory, 1M MAU. | Block |
| Image Background Remover | Higgsfield's terms. The underlying model isn't named. | — | Allow, with "unknown model" recorded |

### 5. Background removal

It isn't needed for most sprites. GPT Image 2.6, Nano Banana 3 and Seedream 5.5 return real transparency when asked for `background: transparent`. Seedream ignored it once, when a pose reference was attached. Higgsfield's Image Background Remover cut that white-background fox out cleanly (`sheet/bg-remover.png`) for 1 credit. Resize can run locally. A local cutout is only a fallback.

### 6. 3D in three.js (`sheet/3d.png`, the crate from the 3D shooter)

| Maker | Triangles | File | Maps | Time | Price | How it looks |
| - | - | - | - | - | - | - |
| WanGP TRELLIS.2 | 19,873 | 7.3 MB | color, metal/rough | 541 s GPU | $0 | **Open top**: not a crate. Panels are smeared. |
| Rodin Gen-2.5 Fast | 20,000 | **1.2 MB** | + normal | 481 s | 3 cr ≈ $0.15 | Clean and simple. Right shape. |
| Meshy 7.1 | 20,000 | 9.5 MB | + normal | 141 s | 39.25 cr ≈ $1.92 | **Best**: matches the brown recessed panels and the retro look. |
| Hunyuan 3D 3.6 | **63,572** (asked 20,000) | 7.3 MB | + normal | 511 s | 49.25 cr ≈ $2.41 | Good, but ignored the triangle limit. |

All four load in three.js with GLTFLoader as one mesh with PBR materials. Meshy's 9.5 MB should be cut to smaller textures before a web build.

### 7. A full game's pictures

- **Glowberry:** 10 picture assets, and 19 finished picture renders over its life, counting remakes. Cancelled and failed jobs aren't charged.
  - GPT Image 2.6: 14.25 cr ≈ **$0.70**.
  - Nano Banana 3: ≈ $0.47.
- **The 3D shooter** (`make-a-3d-first-person-game`): 11 models and 7 textures.
  - With Rodin: ≈ 38 cr ≈ **$1.90**.
  - With Meshy: ≈ 437 cr ≈ **$21**.

### Recommendation: go, through the CLI

- **Pictures:** GPT Image 2.6 by default, with Nano Banana 3 as the cheaper option. Both beat WanGP where WanGP is weak: tiling, keeping a character consistent, and text. They cost cents per game.
- **3D:** Rodin by default, with Meshy as the "detailed" option. TRELLIS.2 made the wrong shape here.
- **Blocked:** Seedream and Hunyuan stay blocked in the policy.
- **Audio** stays on WanGP.
- **Spec change:** the privacy note must also say that Higgsfield may train on what is sent.

### Decision (2026-12-23)

The user chose **go, through the CLI** on the spike page (https://artifacts.stagehopper.app/a/nMhG56HHDTMck8PK). Pictures default to GPT Image 2.6, with Nano Banana 3 as the cheaper option. 3D defaults to Rodin, with Meshy 7.1 as the detailed option: the user rates Meshy best for 3D objects but notes it costs the most. Seedream and Hunyuan stay blocked.

## Connecting the plan route to the studio (2026-12-30)

State after pull request 1: the studio makes pictures with a Higgsfield **API key** (`HiggsfieldApiProvider`, Z-Image Turbo only, billed from the API balance). The provider for the route chosen on 2026-12-23, the **CLI with the plan's credits** (`HiggsfieldProvider`), is written and tested against a fake CLI, but the studio does not use it. This section connects it. Pictures only; 3D through Rodin and Meshy follows later.

8. **Two routes, two maker ids.** The API-key route stays `higgsfield`. The CLI route is `higgsfield-plan`. A job records its maker, so a job sent on one route is always asked about on that route, even after the user switches. Each route keeps its job records in its own folder. Alternative: one id with a mode. Rejected: a switch mid-job would ask the wrong provider and lose a paid picture.

9. **Connecting is a check, not a secret.** The studio never reads the CLI's token. "Connect" runs the CLI's `version` and `account status`; when both answer, the studio saves only that the plan route is on and which model to use. Not installed, not signed in and no credits each get their own message with the command to run (`higgsfield auth login`).

10. **The user picks one picture model for the plan route**: GPT Image 2.6 (default) or Nano Banana 3 (cheaper). Both are in the licence table above as "Allow". They get `policy/models.json` entries matching the CLI's `job_type` names, `gpt_image_2_6` and `nano_banana_3`, and GPT Image's internal name `aurora-img-alpha`.

11. **Paid, with the CLI's own estimate.** The provider declares `paid`, so nothing is sent without approval. Its health asks `generate cost <model>` (free, exact in the spike: 0.75 and 0.5 credits) and reports the price per picture in dollars at the plan's credit rate, and the credits left. The approval text shows the total for the chosen route.

12. **Finishing.** These models return transparent sprites themselves, so the provider asks for `--background transparent` and only resizes on this computer. If a sprite comes back with no transparent pixel, the local cutout from the API route runs as a fallback. Style references are passed to the CLI as `--image-references`, as the spike did.

13. **Settings.** The Higgsfield section offers both routes side by side: "With your plan (Higgsfield CLI)" and "With an API key". The pictures choice becomes WanGP, Higgsfield with your plan, or Higgsfield with an API key, limited to what is connected. Connecting a route selects it.

### Real run (2026-12-31)

After the user's go-ahead, the studio made one real sprite on the plan route with GPT Image 2.6 (Higgsfield CLI 1.2.5): approved on the game's asset list, ready in 19 seconds, 1024 × 1024, and current version 1 of the game's `hero` asset with `gpt_image_2_6` and `aurora-img-alpha` recorded. The credits went from 893.5 to 892.75, the 0.75 that `generate cost` estimated. The background came back fully clear from the model (63.5% of the pixels at alpha 0), so the local cutout did not run. The subject's own pixels are at alpha 250 to 254, not 255: invisible in a game, but a viewer that ignores transparency shows a dark halo.

Not in this step: 3D models, a per-game spending limit, the actual charge per asset in the cost table, pinning a CLI version range.

## Open Questions

- Should the studio offer Higgsfield's audio models too, or keep audio on WanGP only?
- Should the spending limit also apply across all games per month?
