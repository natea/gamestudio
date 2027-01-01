# Spec Delta

## Purpose

Lets a user make a game's sound effects at a paid cloud service with their own key, without running WanGP, while keeping spending, licences and privacy under the user's control.

## ADDED Requirements

### Requirement: The user connects ElevenLabs with their own key
The studio SHALL let the user paste an ElevenLabs API key in Settings, check it without spending credits, and keep an accepted key in the system keychain. A refused key MUST NOT be kept. The key MUST NOT be written to a game folder, a settings file, a log, a page, or a coding agent's environment.

#### Scenario: A working key is connected
- **WHEN** the user pastes a key that ElevenLabs accepts and clicks Connect
- **THEN** Settings shows that ElevenLabs accepts the key, with the plan's name and the credits left
- **AND** on the free plan, Settings says sounds are made only for games marked non-commercial
- **AND** the key is in the keychain and nowhere else

#### Scenario: A refused key
- **WHEN** the user pastes a key that ElevenLabs refuses
- **THEN** Settings says ElevenLabs refused it and gives ElevenLabs' reason
- **AND** nothing is saved

#### Scenario: A key that may not make sound effects
- **WHEN** the key is accepted but its permissions leave out sound effects
- **THEN** Settings says the key needs the sound effects permission and ElevenLabs is not offered as a maker

#### Scenario: The user removes the key
- **WHEN** the user clicks Remove key
- **THEN** the key is deleted from the keychain and sound effects go back to WanGP

### Requirement: The user chooses who makes sound effects
With ElevenLabs connected, the studio SHALL let the user choose WanGP or ElevenLabs for sound effects. Without a connected key the choice MUST be WanGP. The choice MUST NOT change who makes music, voices, pictures or 3D models.

#### Scenario: Sound effects go to ElevenLabs
- **WHEN** ElevenLabs is chosen and a game plans a sound effect and a music loop
- **THEN** the sound effect is made at ElevenLabs
- **AND** the music loop is made by WanGP, or waits when WanGP is not connected

#### Scenario: A sound already has a job
- **WHEN** a sound effect has a job at one maker and the user then changes the choice
- **THEN** that job finishes at the maker that has it

### Requirement: Nothing is spent without approval
Every sound effect made at ElevenLabs SHALL wait for the user's approval, even when "Ask before making" is off. Before approval the studio SHALL show how many sounds will be made at ElevenLabs and that they cost the user's ElevenLabs credits.

#### Scenario: Asking is off
- **WHEN** "Ask before making" is off and a game plans three sound effects for ElevenLabs
- **THEN** none is sent until the user approves them

#### Scenario: Out of credits
- **WHEN** ElevenLabs refuses a sound because the account has too few credits
- **THEN** the sound is marked as failed with a message saying so, and no other sound is sent until the user tries again

### Requirement: A sound is never paid for twice by a retry
The studio SHALL send each approved sound to ElevenLabs at most once per approval. When the studio cannot tell whether a request was charged, it MUST NOT send it again by itself, and SHALL ask the user to make it again.

#### Scenario: The connection drops mid-request
- **WHEN** the connection to ElevenLabs drops after a sound was sent and before its file arrived
- **THEN** the sound is marked as failed with a note that ElevenLabs may have charged for it
- **AND** the studio does not resend it until the user asks

#### Scenario: The studio restarts
- **WHEN** the studio restarts while a sound is being made at ElevenLabs
- **THEN** the sound is shown as failed, not resent

### Requirement: Only licensed sounds reach a game
The studio SHALL make sound effects at ElevenLabs only with a model on its reviewed list. With a key on ElevenLabs' free plan, which has no commercial licence, the studio SHALL make sounds only for a game marked non-commercial, and MUST NOT send a sound for a game marked commercial. Each file SHALL record the model that made it and whether it was made on the free plan. A sound made on the free plan MUST block the release of a game marked commercial until it is made again on a paid plan.

#### Scenario: A free plan and a game that is not sold
- **WHEN** the connected key belongs to ElevenLabs' free plan and the game is marked non-commercial
- **THEN** the sound is made, and its record says it was made on the free plan

#### Scenario: A free plan and a game that is sold
- **WHEN** the connected key belongs to ElevenLabs' free plan and the game is marked commercial
- **THEN** the studio sends nothing, spends nothing, and says the sound needs a paid ElevenLabs plan or a game marked non-commercial

#### Scenario: A free game becomes a game for sale
- **WHEN** a game with a sound made on the free plan is switched to commercial
- **THEN** the release check lists that sound and says to make it again on a paid plan

#### Scenario: Provenance
- **WHEN** a sound effect arrives from ElevenLabs
- **THEN** the game's asset record names the ElevenLabs model and the release check treats it as allowed

### Requirement: The user is told what leaves the computer
The ElevenLabs section in Settings SHALL say that the descriptions of sounds are sent to ElevenLabs, that sounds cost the user's ElevenLabs credits, and that the sounds may be used only inside a game, not shared as standalone files or a sound library, with a paid plan needed for a game that is sold.

#### Scenario: Reading the section
- **WHEN** the user opens the ElevenLabs section before connecting
- **THEN** those three statements are visible

### Requirement: Sounds fit the game
A sound effect from ElevenLabs SHALL meet the same limits as one from WanGP: a supported format, within the asset's length and size limits, with silence trimmed from both ends. A sound whose purpose is to repeat SHALL be made as a loop.

#### Scenario: A short effect
- **WHEN** a jump sound of about one second is made
- **THEN** the file passes the studio's checks for a sound effect and plays in the game

#### Scenario: An ambience
- **WHEN** an asset is described as a looping ambience
- **THEN** ElevenLabs is asked for a loop, and the ends are not trimmed

#### Scenario: A sound the limits reject
- **WHEN** the file is longer or larger than the asset allows
- **THEN** the asset is marked as failed with the reason, as for any maker
