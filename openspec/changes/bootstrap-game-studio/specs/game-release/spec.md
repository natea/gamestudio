# Spec Delta

## Purpose

Produces a web build that runs on its own and publishes it to itch.io with accurate credits and AI disclosure.

## ADDED Requirements

### Requirement: Export a web build
The system SHALL export a self-contained web build that runs from a static host without the studio, the render host or a network service.

#### Scenario: Play the export
- **WHEN** the user opens an exported build from a static web server
- **THEN** the game loads and plays with all of its assets

### Requirement: Block releases that fail checks
The system SHALL refuse to export a release build if its playtest fails or a commercial project contains blocked or quarantined assets.

#### Scenario: Blocked asset present
- **WHEN** the user exports a commercial project that contains a blocked asset
- **THEN** the export stops and names the asset, the model and the term that blocks it

### Requirement: Include credits
The system SHALL generate a credits file covering engine libraries, required model notices and "Made with WanGP", and SHALL make it reachable in the game.

#### Scenario: Required notice
- **WHEN** an included asset's model license requires a visible notice
- **THEN** the exported credits contain that notice

### Requirement: Prepare AI disclosure
The system SHALL generate a summary of AI-generated content by type, for use in store disclosure forms.

#### Scenario: Prepare an itch.io page
- **WHEN** the user prepares a release with generated art and music
- **THEN** the summary lists both and reminds the user to complete itch.io's AI disclosure section

### Requirement: Publish to itch.io on confirmation
The system SHALL upload a build to itch.io only after the user confirms the destination and version, and SHALL NOT change the page's visibility or price.

#### Scenario: Confirmed upload
- **WHEN** the user confirms an upload to a named itch.io project
- **THEN** the build is uploaded and the system shows its channel, version and link

#### Scenario: Upload fails
- **WHEN** itch.io rejects the upload
- **THEN** the system shows the error and does not report the game as published
