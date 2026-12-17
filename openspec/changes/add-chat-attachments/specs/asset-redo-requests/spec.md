# Spec Delta

## Purpose

Lets the coding agent turn the user's feedback about an existing asset into a new version of that asset, with a note and reference pictures, under the same approval and test rules as any other asset.

## ADDED Requirements

### Requirement: The agent can ask for a new version of an asset
The system SHALL let the coding agent ask for a new version of an existing asset, naming the asset and a note on what to change, and optionally a new description and attached pictures to use as references.

#### Scenario: Fox looks washed out
- **WHEN** the user attaches a screenshot and writes "the fox is too pale, make it a deeper orange", and the agent asks for a new version of the fox with that note and the screenshot as a reference
- **THEN** after the run the studio starts a new version of the fox with the note and the reference picture

### Requirement: Redo requests are checked
The system SHALL ignore a redo request that names an unknown asset, an asset already being made, or a reference that is not one of the user's attached pictures, and SHALL say why in the conversation.

#### Scenario: Unknown asset
- **WHEN** the agent asks for a new version of an asset id that is not in the game's list
- **THEN** no job starts, and the conversation says the asset doesn't exist

### Requirement: Redo requests follow the approval setting
The system SHALL start a requested new version at once when "Ask before making art and sound" is off, and SHALL show it on the Assets tab waiting for approval, with the agent's note, when it is on.

#### Scenario: Approval required
- **WHEN** the setting is on and the agent asks for a new version of the music
- **THEN** no job starts, and the Assets tab shows the music with the proposed note and a button to make it

### Requirement: A new version enters only after its test
The system SHALL keep the asset's current version in the game until the new version is ready and the game passes its playtest with it.

#### Scenario: New version fails the test
- **WHEN** the requested new version makes the playtest fail
- **THEN** the game keeps the earlier version, and the new one stays in the asset's list of versions

### Requirement: Reference picture on Make again
The system SHALL accept a reference picture on an asset's Make again form by paste, drop or file picker, and SHALL send it with the job.

#### Scenario: Redo the sky from a photo
- **WHEN** the user drops a photo of a stormy sky on the sky asset's Make again form and makes it again
- **THEN** the job receives the photo as a reference along with the note
