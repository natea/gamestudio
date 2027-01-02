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
The system SHALL run each agent with that agent's own sign-in, SHALL pass it no other credentials from the studio's environment, and SHALL store no agent keys. The key of the user's own model server is the one exception, and SHALL be kept only in the system's keychain or in memory.

#### Scenario: WanGP password is set
- **WHEN** an agent runs while a WanGP password is saved
- **THEN** the agent's environment holds neither the password nor any other agent's keys

### Requirement: Choose the agent's model
The system SHALL let the user name the model each agent uses, and SHALL use the agent's own default when none is named. The choice SHALL be kept separately for each agent.

#### Scenario: Name a model
- **WHEN** the user names a model for Claude Code and asks for a change
- **THEN** Claude Code runs with that model, and the other agents' choices are unchanged

### Requirement: Offer the models an agent lists
The system SHALL offer the models the chosen agent lists for the signed-in account, SHALL send no request to a model to get that list, and SHALL always let the user type a name instead. When an agent gives no list, the system SHALL show the field for a name and keep the saved choice working.

#### Scenario: Choose from the list
- **WHEN** the user opens Settings while Claude Code or Codex is chosen and ready
- **THEN** its models are in a menu, with the agent's own default first

#### Scenario: Very many models
- **WHEN** OpenCode lists hundreds of models
- **THEN** typing part of a name searches them

#### Scenario: The list can't be read
- **WHEN** an update changes how an agent lists its models
- **THEN** the user can still type a name, sees no error, and games keep building with the saved model

### Requirement: Use the user's own model server
The system SHALL let OpenCode use a model on a server the user names that speaks the OpenAI API. It SHALL check before each request that the server answers and has the model, and SHALL NOT use any other model when it doesn't. An unencrypted address on a private network SHALL need the user's confirmation.

#### Scenario: Build overnight on a local model
- **WHEN** OpenCode is set to a model on the user's server and a game is built
- **THEN** every model request of that run goes to that server

#### Scenario: The server is off
- **WHEN** the user asks for a change while the model server doesn't answer
- **THEN** the request is refused with the server's address and the reason, and no other model is used

#### Scenario: Too little context
- **WHEN** the server gives the model less than 65,536 tokens of context
- **THEN** the request is refused before anything runs, and says how much the model has and how much it needs

#### Scenario: Move to another server
- **WHEN** a game's conversation was held on a different server, or on none
- **THEN** the next request starts a new conversation, and every earlier version stays in History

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
