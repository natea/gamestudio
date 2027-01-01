# Spec Delta

## Purpose

Gives coding agents pinned Minecraft guides in the projects where they apply, and says which guide wins when they disagree.

## ADDED Requirements

### Requirement: All thirteen skills come with the studio
The system SHALL include these skills, unchanged, from one pinned commit, with their license: `minecraft-modding`, `minecraft-plugin-dev`, `minecraft-datapack`, `minecraft-commands-scripting`, `minecraft-multiloader`, `minecraft-testing`, `minecraft-ci-release`, `minecraft-world-generation`, `minecraft-resource-pack`, `minecraft-imagegen`, `minecraft-server-admin`, `minecraft-worldedit-ops` and `minecraft-essentials-ops`.

#### Scenario: New mod
- **WHEN** a mod project is made
- **THEN** all thirteen are in the skill folders of every supported coding agent, without a download

#### Scenario: A skill file was changed
- **WHEN** a shipped skill differs from the pinned commit
- **THEN** the studio's own tests fail and name the file

### Requirement: Only mods get Minecraft skills
The system SHALL install Minecraft skills in mod projects only, and SHALL NOT install the web game skills there.

#### Scenario: Web game
- **WHEN** a web game is made or opened
- **THEN** its skill folders and skill list hold no Minecraft skill

### Requirement: Corrections win
The system SHALL install its own skill for the mod's Minecraft version, SHALL tell the agent to read it first, and SHALL say that it wins over the thirteen.

#### Scenario: Skills disagree
- **WHEN** one of the thirteen names a class that is gone in the mod's Minecraft version and the corrections name its replacement
- **THEN** the agent's instructions say to use the replacement

### Requirement: Skills give no extra permissions
A skill SHALL NOT widen what a coding agent may do. Agents SHALL NOT publish, push to GitHub, run a skill's scripts or receive a store token.

#### Scenario: A skill describes publishing
- **WHEN** the agent reads `minecraft-ci-release` while changing a mod
- **THEN** it can write the changelog and version, and the release still waits for the user in the studio
