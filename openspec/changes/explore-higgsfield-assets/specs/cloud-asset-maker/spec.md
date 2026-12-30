# Spec Delta

## Purpose

Let people make a game's picture and 3D assets with a paid cloud service instead of, or alongside, their own GPU machine, while keeping approval, cost, licensing and privacy under the user's control.

## ADDED Requirements

### Requirement: Choose an asset maker per kind of asset
The studio SHALL offer an Asset maker setting that sends pictures (images, sprites, textures), and 3D models if supported, either to WanGP on the user's own machine or to Higgsfield. WanGP SHALL be the default for new and existing installs. Music, sound effects and voices SHALL keep using WanGP.

#### Scenario: Existing install keeps using WanGP
- **WHEN** a user who has never changed the setting approves new assets
- **THEN** every asset is made by WanGP exactly as before, and nothing new needs to be installed or paid for

#### Scenario: Pictures from Higgsfield, sound from WanGP
- **WHEN** the user picks Higgsfield for pictures and approves a sprite and a sound effect
- **THEN** the sprite is made by Higgsfield and the sound effect by WanGP, and both appear as versions in the same way

#### Scenario: No GPU machine
- **WHEN** a new user without WanGP picks Higgsfield during first-run setup
- **THEN** they can make a game whose picture assets come from Higgsfield, and the studio does not require WanGP for them

### Requirement: The user signs in to Higgsfield themselves
The studio SHALL NOT ask for or store the user's Higgsfield password. It SHALL show whether it can reach Higgsfield with the user's sign-in or key, the account balance, and what to do when sign-in fails. An API key, if used, SHALL be stored only in the studio's own settings folder, readable only by the user, and SHALL NOT be given to the coding agent, written into a game, or shown on any page.

#### Scenario: Not signed in
- **WHEN** Higgsfield is chosen but the studio has no working sign-in
- **THEN** Settings says what is missing and how to sign in, and assets routed to Higgsfield wait instead of failing silently

#### Scenario: Agent runs while Higgsfield is set up
- **WHEN** the coding agent runs for a game while a Higgsfield key is configured
- **THEN** the agent's environment and the game's files contain no Higgsfield credential

### Requirement: Price shown before any money is spent
Before submitting assets to Higgsfield, the studio SHALL show the estimated price of what will be made and SHALL submit only after the user approves. A per-game spending limit SHALL refuse a submission that would exceed it, saying why. The cost record SHALL show the actual charge of each asset.

#### Scenario: Approving three assets
- **WHEN** three picture assets routed to Higgsfield are waiting for approval
- **THEN** the approval button shows the estimated total before the user presses it

#### Scenario: Limit reached
- **WHEN** approving an asset would take the game past its spending limit
- **THEN** nothing is submitted, and the asset says the limit was reached and where to change it

### Requirement: Only reviewed models can be sold with
Every Higgsfield model the studio uses SHALL be listed in the studio's model policy with its terms, after review. Each file made by Higgsfield SHALL record which model made it. A file from a model without a policy entry SHALL be blocked from release, as with WanGP.

#### Scenario: Unreviewed model
- **WHEN** Higgsfield makes an asset with a model that has no policy entry
- **THEN** the asset is marked as not sellable and the release step refuses it, naming the model

### Requirement: What leaves the user's network is clear
When Higgsfield is chosen, Settings SHALL say that prompts and reference pictures are sent to Higgsfield. Nothing SHALL be sent to Higgsfield until the user has chosen it. Finished files SHALL be downloaded into the game as soon as they are ready.

#### Scenario: Attachment as reference
- **WHEN** the user asks for a new version of a Higgsfield-made sprite with an attached reference picture
- **THEN** that picture is uploaded to Higgsfield for this request only, as Settings described

### Requirement: Refusals and failures are explained
When Higgsfield refuses or fails a request, including a moderation refusal or a full queue, the asset SHALL show the reason, the game SHALL keep what it had, and the user SHALL be able to try again or make that asset with WanGP instead.

#### Scenario: Moderation refusal
- **WHEN** Higgsfield refuses a fighting game's sprite as unsafe content
- **THEN** the asset says it was refused by Higgsfield, nothing is charged, and "Make again" offers WanGP
