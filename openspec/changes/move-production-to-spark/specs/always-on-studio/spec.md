# Spec Delta

## Purpose

Running the Game Studio unattended on a server, so that it stays up, survives restarts and updates without losing work, and stays apart from a studio used for development.

## ADDED Requirements

### Requirement: The production studio runs without anyone starting it
The production studio SHALL start when its computer starts, with nobody logged in, and SHALL start again by itself after it exits for any reason other than being asked to stop. It SHALL have no limit on how long it runs.

#### Scenario: The computer restarts
- **WHEN** the server restarts and nobody logs in
- **THEN** the studio is reachable at its link within two minutes

#### Scenario: The studio crashes
- **WHEN** the studio's process is killed
- **THEN** it is running again within 30 seconds, and its link still works

#### Scenario: A long day
- **WHEN** the studio has run for 24 hours
- **THEN** it is still running and nobody had to start it again

### Requirement: The link stays the same and is private to the Tailscale network
The production studio SHALL be reachable at one address and link key that do not change across restarts and updates. It SHALL listen only on its computer's Tailscale address and on the computer itself, never on another network.

#### Scenario: A bookmark after an update
- **WHEN** a person opens a bookmarked studio link after the studio was updated and restarted
- **THEN** the studio opens without asking for the link again

#### Scenario: Another network
- **WHEN** a computer that is not on the Tailscale network asks for the studio's port
- **THEN** it gets no answer

### Requirement: Production runs a named build
The production studio SHALL run a build made from one named commit, and SHALL show that commit and the time it was installed in Settings and in its health check. It SHALL NOT run from a folder where code is being edited.

#### Scenario: Which version is this
- **WHEN** a person opens Settings on the production studio
- **THEN** they see the version, the commit it was built from and when it was installed

#### Scenario: Uncommitted work
- **WHEN** a deploy is started from a checkout with uncommitted changes to the studio's code
- **THEN** the deploy refuses and says which files are changed

### Requirement: An update does not cancel work in progress
Stopping, restarting or updating the production studio SHALL NOT cancel a change, playtest or upload that is in progress unless the person doing it says so explicitly. The studio SHALL say whether it is idle. Asset jobs running on the render host are not work in this sense: they continue and are picked up again after a restart.

#### Scenario: Deploy while a game is being changed
- **WHEN** a deploy is started while a game is being changed
- **THEN** the deploy waits until the studio is idle, shows what it is waiting for, and then installs and restarts

#### Scenario: The wait is too long
- **WHEN** the studio is still busy after the deploy's waiting time
- **THEN** the deploy stops without changing anything and says which game is busy

#### Scenario: Forced
- **WHEN** a deploy is forced while a game is being changed
- **THEN** the change is undone, the conversation says the studio closed during the change, and the person can ask again

#### Scenario: Asset job across a restart
- **WHEN** the studio restarts while the render host is making an asset
- **THEN** the asset appears in the game after the restart without being asked for again

### Requirement: A failed update leaves the old version running
An update SHALL be checked after it starts. If the new version does not answer its health check, the previous version SHALL be put back and started, and the deploy SHALL report the failure.

#### Scenario: The new build does not start
- **WHEN** the newly installed version does not answer its health check within one minute
- **THEN** the previous version is running again and the deploy ends with an error

### Requirement: The studio answers a health check without a key
The studio SHALL answer a health check that needs no link key and reveals nothing private: only that it is running, its version and commit, and whether it is idle. Everything else SHALL still need the link key.

#### Scenario: Health
- **WHEN** the health check is asked for without a key
- **THEN** the answer says the studio is running, its version, and whether it is idle, and names no game, person, path or setting

#### Scenario: Still locked
- **WHEN** any other address is asked for without the key
- **THEN** it is refused as before

### Requirement: Secrets work without a desktop keychain
On a computer with no usable keychain, the studio SHALL still keep its secrets (the render host password, the Higgsfield key, a model server key). They SHALL be readable only by the user the studio runs as, kept outside every game folder, never shown in the page, in a log or to a coding agent, and never copied by the backup. The studio SHALL say in Settings where secrets are kept.

#### Scenario: A key on the server
- **WHEN** a person saves the Higgsfield key on the production studio
- **THEN** it works after a restart, no other user on the server can read it, and no game folder, log or backup contains it

#### Scenario: A keychain exists
- **WHEN** the studio runs on a computer with a usable keychain
- **THEN** secrets are kept in the keychain as before

### Requirement: The move brings the games and their history, not the secrets
Moving production SHALL copy every game with its conversation, checkpoints, assets, provenance and release settings, and the studio's settings. It SHALL NOT copy secrets or the old link key. After the move each game SHALL build and pass its playtest on the server. The old computer's games and settings SHALL be left unchanged.

#### Scenario: A moved game
- **WHEN** a moved game is opened on the production studio
- **THEN** its conversation, checkpoints and assets are there, it plays, and a new change to it builds and passes the playtest

#### Scenario: Going back
- **WHEN** the move is judged a failure
- **THEN** the studio on the old computer starts with its games and settings exactly as they were before the move

### Requirement: A development studio is separate from production
A studio run for development SHALL use its own settings folder, games folder, port and link key, and SHALL show a "Development" label on every screen. It SHALL NOT be able to open, change or delete a production game.

#### Scenario: Both at once
- **WHEN** the development studio and the production studio are open in two tabs
- **THEN** the development one is labelled, they list different games, and a change in one never appears in the other

#### Scenario: The wrong link
- **WHEN** the development studio's link key is used on the production studio
- **THEN** it is refused

### Requirement: Building games does not take the render host down
The production studio's own work (building, playtesting, the coding agent) SHALL be limited so that it does not push the render host on the same computer past its memory or heat limits.

#### Scenario: A build during a render
- **WHEN** a game is built and playtested while the render host is making a 3D model
- **THEN** the render host finishes the model and the build finishes

### Requirement: Games on the server are backed up
The games and the studio's settings SHALL be backed up every night to a place that is not the server's own disk. The backup SHALL leave out what can be made again (installed packages, builds) and all secrets. A failed backup SHALL be visible the next day, and one game SHALL be restorable on its own.

#### Scenario: Restore one game
- **WHEN** a game folder is deleted and restored from last night's backup
- **THEN** the game opens with its conversation, checkpoints and assets, and builds

#### Scenario: A missed night
- **WHEN** the backup has not succeeded for more than 36 hours
- **THEN** the studio's Settings and its health check say so
