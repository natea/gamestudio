# Proposal

## Why

The studio people actually use runs on Nate's Mac, started by hand from a development checkout. On 2026-12-30 and 2026-12-31 that cost real work:

- The session that starts it stops it every 2 hours. It was restarted by hand seven times in two days.
- A restart cancels the change being made. One of Leif's requests was undone that way and had to be asked again.
- The Mac was overloaded (load average 480 on 10 cores, 30.7 GB of 31.7 GB swap in use). The build clock stalled, Chrome would not start for the playtest, and a build took over 30 minutes.
- It runs whatever is in the working tree, which was 2 commits behind `origin/main` with 69 uncommitted files, so merged work (Higgsfield) was missing from it.

The DGX Spark is always on, has 20 cores, 121 GB of memory and 975 GB free, and already runs WanGP. Putting the production studio there removes the time limit and the competition for the Mac, and puts the studio next to WanGP instead of behind an SSH tunnel.

## What Changes

- The production studio runs on the Spark as a service that starts at boot, restarts itself after a failure, and has no time limit. It is reached over Tailscale at one fixed link.
- Production runs a packaged build of a named commit, not a working tree. A deploy command builds it on the Mac, installs it on the Spark and restarts the service.
- A deploy or restart never cancels a change in progress without being told to: it waits for the studio to be idle, or refuses.
- The studio stops cleanly when the service manager asks, and answers a health check that needs no key, so the service can be watched.
- Secrets work on a computer with no desktop keychain. They stay readable only by the service's user and outside every game folder.
- The games, settings and conversation history move from the Mac to the Spark once. Secrets are entered again on the Spark, not copied.
- The Mac keeps a studio for development only, with its own settings folder, games folder, port and link key, and a visible "Development" label, so it cannot be mistaken for production or touch production games.
- Games on the Spark are backed up nightly.
- `docs/` gains a page on running the studio as a service.
- Not in this change: making WanGP itself a self-restarting service, public (non-Tailscale) access, more than one user account, and a hosted or paid service of any kind.

## Capabilities

### New Capabilities

- `always-on-studio`: running the studio unattended on a server: starting and restarting by itself, updates that do not lose work, health, secrets without a desktop keychain, backups, and keeping a development studio separate from the production one.

### Modified Capabilities

None. `openspec/specs/` holds no accepted specs yet.

## Impact

- **Code:** `apps/studio/src/home.ts` (secret store), `apps/studio/src/start.ts` and `server.ts` (health check, idle state, clean stop, label), `apps/studio/src/ui/app.tsx` (label), `scripts/` (deploy, migrate, backup), a systemd unit file, `docs/`.
- **The Spark:** a new user service on port 4777 bound to its Tailscale address, Claude Code installed and signed in there, about 6 GB of games, and more CPU, memory and heat from builds and playtests next to WanGP, whose guard stops it under 20 GB available or at 88 C.
- **People:** Nate and Leif get a new link. Nate signs the coding agent in on the Spark once and enters the Higgsfield key and any model server key again.
- **Licenses:** nothing changes. The studio stays a private tool on Nate's own Tailscale network, and nobody is charged for access to WanGP.
- **The Mac:** `~/Games` and `~/.gamestudio` are left as they are until Nate says the move worked.
