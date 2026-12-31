# Spec Delta

## Purpose

Lets games use mature open-source code libraries for physics, screen effects and cameras, while the studio keeps control of which libraries, which versions, and whether a game that uses them may be sold.

## ADDED Requirements

### Requirement: A reviewed list of libraries
The studio SHALL keep a list of code libraries that games may use. Each entry MUST name the package, one exact version, its licence, what it is for, the engines it fits, a review date and a link. An entry SHALL be either allowed or blocked for a game the user sells.

#### Scenario: The first shelf
- **WHEN** the list is read
- **THEN** it holds Rapier and camera-controls as allowed for three.js games
- **AND** it holds LYGIA as blocked, with its licence named

#### Scenario: A library that does not fit the engine version
- **WHEN** an allowed library needs a range of engine versions that leaves out the version in the game template
- **THEN** the studio's own tests fail

### Requirement: Shelf libraries are ready in every game
A new game SHALL have the allowed libraries for its engine installed before the coding agent's first run. A game made before a library joined the shelf SHALL get it the next time the game is opened. A library the game does not import MUST NOT be part of its build.

#### Scenario: A new three.js game
- **WHEN** the user makes a three.js game and the agent imports Rapier in its first run
- **THEN** the build succeeds without any install step by the agent

#### Scenario: An older game
- **WHEN** the user opens a game made before the shelf existed and asks for physics
- **THEN** the shelf libraries are installed before the agent runs

#### Scenario: An unused library
- **WHEN** a game imports none of the shelf libraries
- **THEN** its built files are the same size as before this change, within a few bytes

### Requirement: The agent knows the shelf
Every coding agent SHALL be given a guide that says, for each allowed library, when to use it, when not to, a working example and its common mistakes. The guide MUST say that no other library can be added.

#### Scenario: A physics request
- **WHEN** the user asks for crates that tumble and stack in a three.js game
- **THEN** the agent's instructions point it to Rapier and show how to start it

### Requirement: Libraries off the shelf are refused clearly
The studio SHALL detect, after each agent run, any library the game imports that is not its engine and not an allowed shelf entry. It SHALL tell the agent which import is refused and what to use instead, in the same repair step as a failed build. The studio MUST put back any change the agent makes to the game's dependency lists.

#### Scenario: An unknown library
- **WHEN** the agent writes `import Matter from "matter-js"` in a three.js game
- **THEN** the agent is told that matter-js is not available and that Rapier is
- **AND** the version is not saved until the import is gone

#### Scenario: The agent edits the dependency list
- **WHEN** the agent adds a package to `package.json`
- **THEN** the dependency list is restored and the agent is told why

### Requirement: Credits name the libraries used
A release's credits page SHALL list every shelf library the game imports, with its name, version and full licence text. A library the game does not import MUST NOT be listed.

#### Scenario: A game with physics and a smooth camera
- **WHEN** a game that imports Rapier and camera-controls is exported
- **THEN** the credits page shows both, with the Apache-2.0 and MIT licence texts, under the engine

#### Scenario: A licence file is missing
- **WHEN** a used library's licence file can't be found
- **THEN** the export stops with a message that names the library, and nothing is written

### Requirement: The release check covers libraries
For a game the user means to sell, the release check SHALL block a release that uses a blocked library or a library that is not on the list, and SHALL give the licence name and a link. A game marked non-commercial MUST NOT be blocked for this reason.

#### Scenario: LYGIA in a game for sale
- **WHEN** a commercial game imports `lygia` and the user exports a release
- **THEN** the export is refused with the reason that LYGIA's licence allows commercial use only as a 30-day trial

#### Scenario: The same game, not for sale
- **WHEN** the game's intent is non-commercial
- **THEN** the library check does not block the release
