# Spec Delta

## Purpose

Lets the user choose which coding agent on their computer builds and changes their games, and keeps every supported agent under the same guidance, limits and checks.

## ADDED Requirements

### Requirement: Choose the coding agent
The system SHALL offer Claude Code, Codex, OpenCode, Gemini CLI and Grok Build in its settings and SHALL use the chosen agent for every build and change.

#### Scenario: Pick another agent
- **WHEN** the user chooses Codex in Settings
- **THEN** the next request in any game is sent to Codex, and the choice is kept after the studio restarts

#### Scenario: See each agent's state
- **WHEN** the user opens Settings
- **THEN** each supported agent shows whether it is installed and signed in, with its version when it is installed

### Requirement: Default agent
The system SHALL keep Claude Code for installs that already used it, and on a new install SHALL choose the first agent in the listed order that is installed and signed in.

#### Scenario: New install with only Gemini CLI
- **WHEN** the studio starts for the first time and only Gemini CLI is installed and signed in
- **THEN** Gemini CLI is the chosen agent

#### Scenario: Existing install
- **WHEN** the studio starts with settings saved before this change
- **THEN** Claude Code stays the chosen agent

### Requirement: Explain an agent that is not ready
The system SHALL refuse a build request while the chosen agent is not installed or not signed in, and SHALL say how to install or sign in to that agent and name the other supported agents.

#### Scenario: Chosen agent signed out
- **WHEN** the user asks for a change while the chosen agent is installed but not signed in
- **THEN** no request is sent, and the studio says how to sign in to that agent

### Requirement: Same limits for every agent
The system SHALL run each agent without a person to answer prompts, in the game's folder only, allowed to build and playtest the game and to edit the game's own files.

#### Scenario: Agent asks for a command it may not run
- **WHEN** an agent tries to run a command outside its allowed set, such as git
- **THEN** the command is refused without waiting for an answer, and the run continues or ends on its own

### Requirement: Protected files are checked after every run
The system SHALL treat a run that changed the studio's own files (project settings, the asset manifest and its versions, the imported asset files, the studio's records) as a failed run and SHALL return the game to its last passing version.

#### Scenario: Agent edits the asset manifest
- **WHEN** a run finishes and the asset manifest differs from before the run
- **THEN** the change is undone, nothing is kept as a checkpoint, and the conversation says which file was changed

### Requirement: Same guidance for every agent
The system SHALL give every agent the game's instructions and the pinned game development skills, in the place that agent reads them, so the same request gets the same guidance.

#### Scenario: Codex opens a new game
- **WHEN** a game is created while Codex is the chosen agent
- **THEN** Codex can read the game's instructions and every skill in the pinned pack, and none of these files are part of a release

### Requirement: Use the agent's own account
The system SHALL run each agent with that agent's own sign-in, SHALL pass it no other credentials from the studio's environment, and SHALL store no agent keys.

#### Scenario: WanGP password is set
- **WHEN** an agent runs while a WanGP password is saved
- **THEN** the agent's environment holds neither the password nor any other agent's keys

### Requirement: Switching agents starts a new conversation
The system SHALL start a new conversation for a game when the agent that built its last version differs from the chosen one, and SHALL keep all earlier versions.

#### Scenario: Switch from Claude Code to Gemini CLI
- **WHEN** the user switches to Gemini CLI and asks for a change in a game Claude Code built
- **THEN** Gemini CLI receives the request without Claude Code's session, the conversation notes the switch, and History still lists every earlier version

### Requirement: Show what the agent is doing
The system SHALL show the chosen agent's progress in plain words while it works, and its final summary when it ends, whichever agent it is.

#### Scenario: Agent edits and tests
- **WHEN** any supported agent reads a file, writes a file and runs the playtest
- **THEN** the studio shows "Reading", "Writing" and "Playing the game to test it" steps, and the agent's closing summary in the conversation
