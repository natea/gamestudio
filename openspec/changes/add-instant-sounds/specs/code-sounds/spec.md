# Spec Delta

## Purpose

Gives every game sound effects from its first version, on any computer, by building them in code, and lets generated sounds replace them later without touching the game.

## ADDED Requirements

### Requirement: A sound effect can be made in code
A game SHALL be able to give any sound effect a code sound: a list of numbers, kept with the asset's id, from which the sound is built in the browser. A code sound MUST need no file, no network request and no render host.

#### Scenario: A new game with no render host
- **WHEN** the user makes a game on a computer with no WanGP and no cloud key, and the agent gives the jump a code sound
- **THEN** the jump is heard the first time the game is played

#### Scenario: A sound with no file and no code sound
- **WHEN** a sound effect has neither
- **THEN** playing it is silent and nothing fails, as today

### Requirement: A generated file takes over
When a sound effect has both a code sound and a generated file in the game, the game SHALL play the file. The switch MUST need no change to the game's code.

#### Scenario: WanGP makes the jump sound later
- **WHEN** a generated jump sound passes its test and joins the game
- **THEN** the next time the game loads, the generated sound plays and the code sound does not

#### Scenario: The generated version is removed
- **WHEN** the user goes back to a version of the game without the generated file
- **THEN** the code sound plays again

### Requirement: Code sounds obey the game's sound controls
A code sound SHALL follow the same mute, volume, loop and stop behaviour as a loaded sound, and SHALL be about as loud as a generated sound effect.

#### Scenario: The player mutes the game
- **WHEN** the game is muted and a code sound is played
- **THEN** nothing is heard

#### Scenario: A list of numbers that would play for a minute
- **WHEN** a code sound would be longer than the limit for sound effects
- **THEN** it is not played, and the game reports a warning that names the sound

### Requirement: The agent gives sound effects a code sound
The coding agent's instructions SHALL tell it to give every sound effect a code sound when it adds the sound, and SHALL supply tested starting numbers for common game sounds.

#### Scenario: The first version of a platform game
- **WHEN** the agent builds a game with a jump, a coin and a hit
- **THEN** each of the three has a code sound, based on the supplied recipes

### Requirement: The user can keep a code sound
The Assets tab SHALL show a sound effect that plays from code as made in code, SHALL let the user hear it, and SHALL let the user keep it. A kept sound MUST NOT be sent to any maker, automatically or as part of a group, until the user clears the choice.

#### Scenario: Keeping a sound when the maker is paid
- **WHEN** ElevenLabs is the sound maker, a game has five sound effects, and the user keeps two code sounds
- **THEN** the approval asks about three sounds

#### Scenario: Changing one's mind
- **WHEN** the user clears "keep" on a sound
- **THEN** the sound is planned for making like any other

### Requirement: Code sounds are credited and disclosed correctly
A release that uses a code sound SHALL name the sound library and its licence in the credits. A code sound MUST NOT be counted as an AI-generated sound file in the AI disclosure.

#### Scenario: A game with only code sounds
- **WHEN** the game is exported
- **THEN** the credits list ZzFX under the MIT licence
- **AND** the disclosure says there are no AI-generated sound files and that the code was written by an AI agent
