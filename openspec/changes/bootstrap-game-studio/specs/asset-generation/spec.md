# Spec Delta

## Purpose

Gets game-ready art, 3D models, music, sound effects and voices from Deepy Prime, with the user in control of what enters the game.

## ADDED Requirements

### Requirement: Plan assets before generating
The system SHALL list the assets a game needs, each with its type, purpose and technical limits, and let the user edit the list. By default it SHALL start making new assets when a change is ready. A setting SHALL make it wait for the user to approve each asset instead.

#### Scenario: Make new assets by default
- **WHEN** a change is ready, a render host is connected and the game lists assets that were never made or tried
- **THEN** the system starts a job for each of them, except those that need a license condition confirmed

#### Scenario: Approve each asset first
- **WHEN** the user has turned on "Ask before making art and sound"
- **THEN** the system shows the proposed assets and starts no jobs until the user approves some or all of them

### Requirement: Generate supported asset types
The system SHALL request images, sprites with transparency, textures, static 3D models, music, sound effects and voice lines from Deepy Prime.

#### Scenario: Mixed batch
- **WHEN** the user approves a character sprite, a crate model and a theme tune
- **THEN** each becomes a job and returns a file in a format the project's engine loads

#### Scenario: Unsupported request
- **WHEN** the list needs a rigged 3D character
- **THEN** the system says it cannot generate one and offers an alternative, such as a sprite or a model animated in code

### Requirement: Keep a consistent style
The system SHALL let the user approve a style reference for the project and SHALL supply it with later visual jobs.

#### Scenario: Second character
- **WHEN** the user generates a new character after approving a style reference
- **THEN** the job includes that reference

### Requirement: Show job progress
The system SHALL show whether each job is queued, running, ready, failed, cancelled or disconnected, and SHALL let the user cancel it.

#### Scenario: Cancel a running job
- **WHEN** the user cancels a running job
- **THEN** the host stops working on it and the game keeps its current asset

### Requirement: Submit each job once
The system SHALL NOT generate an asset twice because a response was lost or the studio restarted.

#### Scenario: Lost response
- **WHEN** the connection drops after a job is submitted and the studio retries
- **THEN** the host returns the original job instead of starting another

### Requirement: Validate files before import
The system SHALL check each file's format, dimensions, size, transparency and audio length against the asset's limits before it enters the game.

#### Scenario: Sprite without transparency
- **WHEN** a sprite that needs transparency arrives with a solid background
- **THEN** the system rejects the file, keeps the placeholder and offers to redo the job

### Requirement: Replace an asset without code changes
The system SHALL let the user redo, replace or revert one asset without changing game code or other assets.

#### Scenario: Redo with a note
- **WHEN** the user asks for the same crate "with rusty edges"
- **THEN** a new version is generated and the previous version stays available

#### Scenario: Use the user's own file
- **WHEN** the user supplies their own file for an asset
- **THEN** the system validates it and uses it in place of a generated one

### Requirement: Record render cost
The system SHALL record each job's elapsed time, host GPU, models used and outcome, including failed jobs.

#### Scenario: View project totals
- **WHEN** the user opens the project's render summary
- **THEN** it shows time per asset type and the share spent on rejected or failed jobs
