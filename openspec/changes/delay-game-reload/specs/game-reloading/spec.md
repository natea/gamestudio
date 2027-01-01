# Spec Delta

## Purpose

Lets the player decide when the game on the Play tab moves to a new version, so that finished assets and changes don't interrupt a game being played.

## ADDED Requirements

### Requirement: New versions load automatically unless turned off
The system SHALL offer a choice under the game to load new versions automatically, on by default, and SHALL remember it in the browser. While it is on, the game SHALL reload when a new version is ready.

#### Scenario: Left on
- **WHEN** the choice is on and a finished asset enters the game
- **THEN** the game reloads with the new asset and no notice is shown

#### Scenario: Remembered
- **WHEN** the player turns the choice off and opens the page again in the same browser
- **THEN** the choice is still off

### Requirement: A new version waits while the choice is off
While the choice is off, the system SHALL keep the running game as it is when a new version is ready, whether it came from assets, a change or History, and SHALL say on the Play tab that a new version is ready.

#### Scenario: An asset arrives during play
- **WHEN** the choice is off and a finished asset enters the game
- **THEN** the running game goes on without starting over, and the Play tab says a new version is ready

#### Scenario: The first version
- **WHEN** the choice is off and a new game's first version is ready
- **THEN** it is shown without waiting

### Requirement: A waiting version loads on demand
The system SHALL load the newest version when the player chooses "Load it now", chooses "Restart", or turns the choice back on while a version waits. The notice SHALL then go away.

#### Scenario: Load it now
- **WHEN** a new version waits and the player chooses "Load it now"
- **THEN** the game starts over with the newest version and the notice is gone

#### Scenario: Several versions arrived
- **WHEN** three new versions became ready while the player kept playing, and the player then chooses "Restart"
- **THEN** the game starts over with the last of the three
