# Spec Delta

## Purpose

Lets a user make a game's background music at a paid cloud service with their own key, without running WanGP, while keeping spending and licence conditions under the user's control.

## ADDED Requirements

### Requirement: The user chooses who makes music
With an ElevenLabs key on a plan that can make music, the studio SHALL let the user choose WanGP or ElevenLabs for music. Without such a key the choice MUST be WanGP. The choice MUST NOT change who makes sound effects, voices, pictures or 3D models.

#### Scenario: Music goes to ElevenLabs
- **WHEN** ElevenLabs is chosen for music and a game plans a music loop
- **THEN** the loop is made at ElevenLabs once the user approves it

#### Scenario: A free plan
- **WHEN** the connected key is on ElevenLabs' free plan
- **THEN** ElevenLabs is not offered for music, and Settings says music there needs a paid plan
- **AND** sound effects keep working as before

#### Scenario: The plan stops being paid
- **WHEN** ElevenLabs is chosen for music and the key's plan becomes the free plan
- **THEN** no music is sent, and the studio says music needs a paid plan

### Requirement: Nothing is spent on music without approval
Every track made at ElevenLabs SHALL wait for the user's approval, even when "Ask before making" is off. Before approval the studio SHALL show how many tracks and how many seconds of music will be made at ElevenLabs, and that they cost the user's ElevenLabs credits.

#### Scenario: Approving music
- **WHEN** a game plans one music loop for ElevenLabs
- **THEN** the Assets tab says ElevenLabs will make 1 track of about 30 seconds before the user approves it

#### Scenario: Out of credits
- **WHEN** ElevenLabs refuses a track because the account has too few credits
- **THEN** the track is marked as failed with a message saying so, and nothing was charged for it

### Requirement: A track is never paid for twice by a retry
The studio SHALL send each approved track to ElevenLabs at most once per approval. When the studio cannot tell whether a request was charged, it MUST NOT send it again by itself, and SHALL ask the user to make it again.

#### Scenario: The connection drops mid-request
- **WHEN** the connection drops after a track was sent and before its file arrived
- **THEN** the track is marked as failed with a note that ElevenLabs may have charged for it, and is not resent

#### Scenario: A long wait
- **WHEN** ElevenLabs takes several minutes to answer for a long track
- **THEN** the studio keeps waiting and shows the track as being made

### Requirement: Music in a game that earns money needs confirmed conditions
The studio SHALL make music at ElevenLabs only with a model on its reviewed list. For a game marked commercial, the studio MUST NOT make or release ElevenLabs music until the user has confirmed that the game has earned less than US$500,000 and that all their games together earned less than US$1,000,000 in their last financial year. A game marked non-commercial needs no confirmation. Each file SHALL record the model that made it.

#### Scenario: A game that is never sold
- **WHEN** a game marked non-commercial plans music for ElevenLabs on a paid plan
- **THEN** the track can be approved without confirming anything

#### Scenario: A game that is sold, conditions not confirmed
- **WHEN** a game marked commercial plans music for ElevenLabs
- **THEN** the track shows the two conditions with their source, and cannot be approved until both are confirmed

#### Scenario: A free game becomes a game for sale
- **WHEN** a game with ElevenLabs music is switched to commercial and the conditions are not confirmed
- **THEN** the release check lists the track with the conditions to confirm

### Requirement: The user is told the music rules
The ElevenLabs section in Settings SHALL say that music needs a paid plan, that the descriptions of tracks are sent to ElevenLabs, that the music may be used only inside a game and not shared as standalone tracks or a music library, and that a game earning more than the Indie Game limits needs ElevenLabs' Enterprise Music plan.

#### Scenario: Reading the section
- **WHEN** the user opens the ElevenLabs section
- **THEN** those statements are visible

### Requirement: Music fits the game
A track from ElevenLabs SHALL be instrumental, in a format the studio's checks accept, and within the asset's length and size limits. It SHALL be asked for at the length the studio asks every music maker for: 30 seconds, or the asset's longest allowed length when that is shorter. Its ends MUST NOT be trimmed, so a loop keeps its length.

#### Scenario: A background loop
- **WHEN** a night-forest loop is made
- **THEN** the file passes the studio's checks for music, has no vocals asked for, and plays in the game

#### Scenario: A track the limits reject
- **WHEN** the file is longer or larger than the asset allows
- **THEN** the asset is marked as failed with the reason, as for any maker
