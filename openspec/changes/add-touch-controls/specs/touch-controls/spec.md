# Spec Delta

## Purpose

Makes games playable on phones and tablets through one controls layer shared by keys and touch, and proves it in the playtest before a game is released.

## ADDED Requirements

### Requirement: One controls layer for keys and touch
A new game SHALL declare its controls once, as movement, an optional look area and named buttons, and SHALL read all player input through that declaration. Each control MUST work from the keyboard and from touch with the same effect in the game.

#### Scenario: Moving with a stick or with arrow keys
- **WHEN** the player drags the on-screen stick to the right, or holds the right arrow key
- **THEN** the player's character moves right in both cases

#### Scenario: A button
- **WHEN** the player taps the Jump button, or presses Space
- **THEN** the character jumps once in both cases

### Requirement: On-screen controls appear only when needed
On a device whose main pointer is a finger, the game SHALL show its stick and buttons over the game. On a device with a keyboard and mouse it MUST show none. The game SHALL switch when the player switches between touch and keys.

#### Scenario: A phone
- **WHEN** the game opens on a phone
- **THEN** the buttons are visible at the lower right, each at least 48 CSS pixels across, and a stick appears where the left thumb touches

#### Scenario: A laptop
- **WHEN** the game opens on a laptop
- **THEN** no on-screen controls are drawn

#### Scenario: A tablet with a keyboard attached
- **WHEN** the player presses a key after the on-screen controls were shown
- **THEN** the on-screen controls are hidden

### Requirement: The whole game is reachable by touch
Everything the player must do to start, play, pause, restart and finish a game SHALL be possible by touch alone.

#### Scenario: A start screen
- **WHEN** a game waits at "Press Enter to start" and the player taps the screen
- **THEN** the game starts

#### Scenario: Game over
- **WHEN** the player loses and taps the screen or the restart button
- **THEN** a new round starts

### Requirement: The playtest checks touch
After the key pass, the playtest SHALL open the game at phone size with touch input, use every declared control, and report as a problem any control that is off the screen, overlaps another, or changes nothing in the game's state. It SHALL save a screenshot of the phone layout. A failed touch pass MUST be given to the coding agent to repair, like any other playtest problem.

#### Scenario: A button that does nothing
- **WHEN** tapping the Fire button changes nothing in the game's state
- **THEN** the playtest fails with a message that names the Fire button and says it was tested on a phone

#### Scenario: A start screen that needs a key
- **WHEN** the game can't be started by any tap
- **THEN** the playtest fails with a message saying the game can't be started by touch

#### Scenario: All controls work
- **WHEN** the stick and every button change the game's state
- **THEN** the touch pass succeeds and the report includes the phone screenshot

### Requirement: Games that are not for touch say so
A game made before the controls layer existed, or one that declares itself keyboard-only with a reason, SHALL skip the touch pass. The playtest report MUST say the game was not tested for touch, and the studio MUST NOT mark such a game as playable on phones.

#### Scenario: An older game
- **WHEN** a game without the controls layer is playtested
- **THEN** the key pass runs as before and the report says touch was not tested

### Requirement: Upright phones get a clear note
A game laid out for a wide screen SHALL show a note asking the player to turn the phone when it is opened upright on a small screen, and SHALL hold input until the screen is wide. A game that declares itself upright MUST NOT show the note and SHALL be touch-tested upright.

#### Scenario: A wide game on an upright phone
- **WHEN** the player opens the game holding the phone upright
- **THEN** the game shows "Turn your phone sideways" and resumes when the phone is turned

### Requirement: The store page reflects the touch test
When a game's latest release passed the touch pass, the store page step SHALL mark the game as playable on phones on itch.io. When it did not pass or was skipped, the step MUST leave that setting as the user has it.

#### Scenario: A touch-tested game is published
- **WHEN** the user updates the itch.io page of a game whose release passed the touch pass
- **THEN** the page's mobile setting is turned on
