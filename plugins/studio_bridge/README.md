# Studio Bridge

A WanGP plugin that lets Game Studio hand asset jobs to Deepy Prime. Tested with WanGP 21.33.

## Install

1. Copy this folder into WanGP's `plugins` folder as `studio_bridge`.
2. In WanGP, choose Deepy Prime, turn on Studio Bridge in the Plugins tab, and restart WanGP.

The bridge uses WanGP's own address and password. Set a password if other people can reach the machine.

## What it does

| Request | Result |
| --- | --- |
| `GET /studio_bridge/health` | Versions, GPU, and what to change when it is not ready |
| `POST /studio_bridge/jobs` | Starts a job. Sending the same id again returns the same job |
| `GET /studio_bridge/jobs/{id}?after=n` | State, progress and new events |
| `POST /studio_bridge/jobs/{id}/cancel` | Stops the job |
| `GET /studio_bridge/jobs/{id}/files/{n}` | The finished file |

Jobs run one at a time and continue after a restart. Each result names every model that had a part in it. After Deepy finishes, the bridge cuts out sprites with BiRefNet, resizes pictures, and trims and evens out sound.

Jobs are kept in `~/.studio-bridge`. Delete that folder while WanGP is stopped to clear them.

Run its tests from the repository with `bun run test:bridge`.
