# Spec Delta

## Purpose

Keeps each game as a self-contained project on the user's machine that can be created, resumed, rolled back and opened with other tools.

## ADDED Requirements

### Requirement: Create a project from a description
The system SHALL create a game project from a plain-language description, without requiring the user to choose an engine or write code.

#### Scenario: Description only
- **WHEN** the user submits "a fox collects glowing berries in a forest" as a new game
- **THEN** the system creates a project, states whether it will be 2D or 3D, and starts building

#### Scenario: User states a preference
- **WHEN** the description asks for a supported engine by name
- **THEN** the project uses that engine

#### Scenario: Unsupported engine
- **WHEN** the description asks for an engine the studio does not support
- **THEN** the system says so and offers the supported choices before creating files

### Requirement: Projects are portable folders
The system SHALL store a project's source, assets and asset records in one folder that runs and builds without the studio.

#### Scenario: Open outside the studio
- **WHEN** the user copies a project folder to another machine and follows its README
- **THEN** the game runs without the studio or a render host

### Requirement: Resume a project
The system SHALL restore a project's conversation, latest build and pending asset jobs when it is reopened.

#### Scenario: Restart during asset generation
- **WHEN** the studio restarts while an asset job is running on the render host
- **THEN** reopening the project shows that job's current state without submitting it again

### Requirement: Roll back to a checkpoint
The system SHALL save a checkpoint after each change that passes its checks, and SHALL let the user restore any checkpoint.

#### Scenario: Undo an unwanted change
- **WHEN** the user restores an earlier checkpoint
- **THEN** code, assets and asset records return to that state and the later checkpoints stay available
