# Spec Delta

## Purpose

Turns chat requests into a game that has been run and checked, and lets the user play it safely beside the conversation.

## ADDED Requirements

### Requirement: Build a playable first version
The system SHALL produce a playable first version using placeholder art, without waiting for generated assets.

#### Scenario: No render host connected
- **WHEN** the user creates a game with no render host configured
- **THEN** the system delivers a playable build with placeholders and lists the assets it would generate

### Requirement: Refine through conversation
The system SHALL apply follow-up requests to the existing game and keep its engine, saved data and unrelated behavior.

#### Scenario: Small change
- **WHEN** the user asks for a faster fall after a jump
- **THEN** the system changes the jump and the preview shows the new build

### Requirement: Check builds before presenting them
The system SHALL run each build in a browser, send it input, and present it as ready only when it loads without errors and responds.

#### Scenario: Build has an error
- **WHEN** a build throws an error during its check
- **THEN** the system tries to fix it and does not label that build ready

#### Scenario: Fix attempts run out
- **WHEN** the system cannot fix a build within the user's effort limit
- **THEN** it reports the failure with the error and keeps the last passing checkpoint as the current game

### Requirement: Isolated preview
The system SHALL run previews so that game code cannot read studio data, control the studio, or reach the render host.

#### Scenario: Game code calls the studio
- **WHEN** code in a previewed game requests a studio or render host address
- **THEN** the request is refused

### Requirement: User controls effort
The system SHALL let the user limit improvement passes and elapsed time for a request, and stop work at any point.

#### Scenario: Stop during a build
- **WHEN** the user presses stop
- **THEN** agent work ends and the project returns to its last passing checkpoint

### Requirement: Missing coding agent is explained
The system SHALL detect whether a supported coding agent is installed and signed in before it accepts a build request.

#### Scenario: No agent found
- **WHEN** no supported coding agent is available
- **THEN** the system names the supported agents and how to install one, and submits nothing
