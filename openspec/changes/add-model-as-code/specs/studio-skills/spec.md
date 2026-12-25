# Spec Delta

## Purpose

Lets Game Studio ship guides it writes itself to every coding agent, next to the vendored game development skills, without changing the vendored copy.

## ADDED Requirements

### Requirement: Studio skills installed with vendored skills
The system SHALL install its own skills into each game's agent skill folders, next to the vendored skills, every time it installs guidance.

#### Scenario: New game
- **WHEN** a game is created
- **THEN** `.claude/skills/code-models/SKILL.md` and `.agents/skills/code-models/SKILL.md` exist next to the vendored skills

#### Scenario: Existing game opened
- **WHEN** a game made before this change is opened
- **THEN** it gets the studio skills too, and they stay git-ignored like the vendored ones

### Requirement: Listed for agents without skill support
The skill list written into the instructions for other agents SHALL include the studio skills, with their descriptions, the same way it lists the vendored ones.

#### Scenario: AGENTS.md lists code-models
- **WHEN** guidance is installed
- **THEN** `AGENTS.md` and `GEMINI.md` list `code-models` with its description

### Requirement: Vendored skills stay unchanged
Studio skills SHALL NOT change the vendored skills' files, their pin or their license notice. A studio skill SHALL NOT replace a vendored skill that has the same name.

#### Scenario: Name clash
- **WHEN** a studio skill has the same name as a vendored skill
- **THEN** installing guidance fails with an error naming the skill, rather than overwriting either one
