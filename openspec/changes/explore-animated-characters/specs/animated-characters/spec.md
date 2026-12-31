# Spec Delta

## Purpose

Lets a 3D game have characters that idle, walk and jump instead of sliding, without the user needing to know anything about rigs or animation, and without any game depending on a tool the user has not installed.

These requirements apply only to the paths whose spike in design.md ends in go.

## ADDED Requirements

### Requirement: A character carries named moves
A character SHALL offer its moves by name from a fixed list that starts with `idle`, `walk`, `run`, `jump`, `hit` and `fall`. Each move MUST state whether it loops, how long it lasts, and for a travelling move the ground speed it was made for.

#### Scenario: A game plays a move
- **WHEN** the game asks a character to play `walk`
- **THEN** the character plays its walk and blends from the move it was in, with no visible jump in pose

#### Scenario: A move the character doesn't have
- **WHEN** the game asks for a move the character lacks
- **THEN** the character plays `idle` and the playtest reports the missing move by name

### Requirement: A game works before its character exists
A game SHALL run and be playable when a character has not been made yet or failed to be made. The placeholder MUST still show which move is playing.

#### Scenario: No character yet
- **WHEN** a game that uses a character is opened before any art has been made
- **THEN** a placeholder figure stands in, and it visibly idles, walks and jumps

#### Scenario: The character can't be made
- **WHEN** the tool that makes characters is missing or fails
- **THEN** the game keeps its placeholder, and the user is told what was missing and how to get it

### Requirement: Feet match the ground
A character's walking and running SHALL keep a planted foot in place on the ground at the speed the game moves the character.

#### Scenario: The game moves the character faster than the walk was made for
- **WHEN** the game's movement speed differs from the speed stated for the move
- **THEN** the move's playback rate follows the movement speed, so the feet do not skate

#### Scenario: Feet skate anyway
- **WHEN** a planted foot drifts more than 3 cm across the ground during the playtest
- **THEN** the playtest reports the move, the foot and the distance

### Requirement: Motion is checked before a version is kept
The playtest SHALL check every move a game uses and give the coding agent a result it can act on.

#### Scenario: A move is checked
- **WHEN** the playtest runs on a game with a character
- **THEN** for each move used it produces a strip of evenly timed frames and a report of looping faults, foot slide and missing moves

#### Scenario: A looping move pops
- **WHEN** the last and first pose of a looping move don't match
- **THEN** the playtest reports the move as not looping cleanly

### Requirement: Static models keep working
A game that uses only static models SHALL behave exactly as before this change, and a request for a character MUST NOT be needed for any existing game to build, test or release.

#### Scenario: An existing game
- **WHEN** a game made before this change is built and playtested
- **THEN** the result is the same as before, with no motion checks run

### Requirement: Characters need nothing from the internet at play time
A character and its moves SHALL be files inside the game. A released game MUST NOT fetch a skeleton, a move or a tool from an outside address.

#### Scenario: A released game offline
- **WHEN** a released game with a character is opened with no network
- **THEN** the character loads and every move plays

### Requirement: A character keeps a record of how it was made
Each character SHALL record which tools and models made its shape, skeleton and moves, with the license of each, and the release check MUST block a game whose character includes a part that may not be sold.

#### Scenario: A move from a model that forbids commercial use
- **WHEN** a character's move came from a model whose license forbids selling the result
- **THEN** the release check blocks the game and names the move and the license

### Requirement: Optional tools stay optional
The studio SHALL make characters with no extra program installed. Any path that needs an outside program MUST be offered only when that program is present, and the studio MUST NOT install it without the user's say-so.

#### Scenario: Blender is not installed
- **WHEN** the user asks for a character on a computer without the optional tools
- **THEN** the studio makes one by the built-in path and does not show an error
