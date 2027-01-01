# Spec Delta

## Purpose

Lets the user choose which coding agent on their computer builds and changes their games, and keeps every supported agent under the same guidance, limits and checks.

## ADDED Requirements

### Requirement: Antigravity CLI is a supported agent
The system SHALL offer Antigravity CLI beside the other coding agents, and SHALL hold it to every requirement that applies to a supported agent: readiness, limits, protected files, guidance, its own account, model choice, switching and progress in plain words.

#### Scenario: Build a game with Antigravity CLI
- **WHEN** Antigravity CLI is chosen, installed and signed in, and the user asks for a change
- **THEN** it makes the change in the game's folder, the studio shows its steps in plain words, and the change is kept only after the build and playtest pass

#### Scenario: Continue a conversation
- **WHEN** the user asks for a second change in a game Antigravity CLI last changed
- **THEN** the second request continues the same Antigravity conversation

#### Scenario: Installed but signed out
- **WHEN** Antigravity CLI is chosen and has no saved sign-in
- **THEN** no request is sent, no sign-in is started, and the studio says to run `agy login`, or `agy login --no-browser` on a server

#### Scenario: A model the account doesn't have
- **WHEN** the user names a model that the account can't use
- **THEN** the run fails with Antigravity's own message, and no other model is used instead

### Requirement: The studio's limits hold whatever the user's Antigravity settings say
The system SHALL give Antigravity CLI its limits with each run, and MUST NOT change the user's own Antigravity settings. Rules in the user's settings that allow more MUST NOT let a run use git or write the studio's own files. The system MUST NOT use the option that approves every action.

#### Scenario: The user allows everything in their own settings
- **WHEN** the user's own Antigravity settings approve every command and a run tries `git commit`
- **THEN** the command is refused and the run goes on or ends by itself

#### Scenario: After a run
- **WHEN** a run ends, for whatever reason
- **THEN** the user's Antigravity settings file is the same as before the run

#### Scenario: A refused action
- **WHEN** a run tries something that needs a person's approval
- **THEN** it is refused without waiting for an answer

### Requirement: Say which Google agent an account works with
The system SHALL say, where it explains Gemini CLI, that it needs a company Code Assist license or a paid API key, and SHALL name Antigravity CLI for personal Google accounts.

#### Scenario: Gemini CLI is not installed
- **WHEN** the user opens Settings on a computer without Gemini CLI
- **THEN** its entry says who can use it, and that a personal Google account works with Antigravity CLI instead

#### Scenario: Gemini CLI already in use
- **WHEN** an install has Gemini CLI as its chosen agent
- **THEN** it stays chosen and works as before

### Requirement: A new install still prefers the agents tested most
On a new install, the system SHALL choose Antigravity CLI only when none of Claude Code, Codex and OpenCode is ready.

#### Scenario: Only Google's agents are ready
- **WHEN** the studio starts for the first time and only Antigravity CLI and Gemini CLI are installed and signed in
- **THEN** Antigravity CLI is the chosen agent
