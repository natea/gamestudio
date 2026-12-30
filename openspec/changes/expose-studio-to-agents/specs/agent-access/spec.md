# Spec Delta

## Purpose

Lets agents that run outside the studio, such as a Paperclip company's agents, build and change games through it, while the user keeps control of access, cost, licenses and publishing.

## ADDED Requirements

### Requirement: Agents connect over MCP
The system SHALL offer an MCP endpoint over HTTP at a fixed path, with tools to list games, read one game, see its playtest screenshots, create a game, request a change, stop a request, restore a version and export a release.

#### Scenario: An agent looks for tools
- **WHEN** an agent with a valid key connects and asks for the list of tools
- **THEN** it receives those eight tools, each with a description, its inputs, and whether it only reads

#### Scenario: A call without earlier messages
- **WHEN** an agent without MCP support sends a single tool call with an HTTP client and a valid key
- **THEN** it receives the same result as an MCP client

### Requirement: Access is off until the user adds an agent
The system SHALL refuse every request to the endpoint until the user adds an agent in Settings.

#### Scenario: New install
- **WHEN** no agent has been added and a request reaches the endpoint
- **THEN** it is refused, and no game or setting is revealed

### Requirement: Each agent has its own key
The system SHALL give each added agent a name and its own key, show the key once, keep only a form it can't be read back from, and let the user remove it at any time. Keys SHALL keep working after the studio restarts.

#### Scenario: Restart
- **WHEN** the studio restarts and an agent uses the key it already had
- **THEN** the request is accepted

#### Scenario: Removed agent
- **WHEN** the user removes an agent and it makes another request
- **THEN** the request is refused, and other agents' keys still work

### Requirement: Agent keys open nothing else
The system SHALL accept agent keys only at the agent endpoint, and the page's own key only for the page.

#### Scenario: Agent key on the page's API
- **WHEN** a request to the page's API carries an agent key
- **THEN** it is refused

### Requirement: Agents on another computer
The system SHALL listen only on its own computer, and SHALL accept requests forwarded to the agent endpoint under one extra address the user entered. Nothing else SHALL be served under that address.

#### Scenario: Through a private network
- **WHEN** the user entered their Tailscale address and an agent on another computer calls the endpoint through it with a valid key
- **THEN** the request is accepted

#### Scenario: The page at the extra address
- **WHEN** someone opens the studio's page or its API under the extra address
- **THEN** the request is refused

#### Scenario: A web page tries the endpoint
- **WHEN** a browser page sends a request to the endpoint
- **THEN** it is refused, whatever key it carries

### Requirement: Every tool answers quickly
The system SHALL answer every tool call within 8 seconds. Work that takes longer SHALL continue after the answer, which gives the id of the request.

#### Scenario: Create a game
- **WHEN** an agent creates a game that will take 20 minutes to build
- **THEN** it receives the game's id and a request id within 8 seconds, and the build continues

### Requirement: Requests have a lasting outcome
The system SHALL record each agent request as working, ready, failed, stopped or interrupted, with the studio's summary or the problems found, and SHALL keep the record after a restart.

#### Scenario: Finished while the agent was away
- **WHEN** an agent reads the game an hour after its request finished
- **THEN** it sees how that request ended and what was changed or went wrong

#### Scenario: The studio closed in the middle
- **WHEN** the studio closes during an agent's request and is started again
- **THEN** the request is shown as interrupted, and the game is back at its last working version

#### Scenario: The request fails before the coding agent starts
- **WHEN** the first build fails or the coding agent isn't ready
- **THEN** the request is recorded as failed, with the reason

### Requirement: Repeating a call does not repeat the work
The system SHALL accept a name chosen by the agent for each request that starts work, and SHALL return the original request when the same agent uses the same name again.

#### Scenario: The answer was lost
- **WHEN** an agent's create call times out on its side and it repeats the call with the same name
- **THEN** it receives the game from the first call, and no second game is made

#### Scenario: Same name, different request
- **WHEN** an agent uses an earlier name with a different description
- **THEN** the call is refused with an explanation

### Requirement: Agent requests pass the same checks
The system SHALL handle an agent's request like the user's own: the same build, playtest, repairs, limits, protected files, versions and license checks.

#### Scenario: The change breaks the game
- **WHEN** an agent's change still fails the playtest after the allowed repairs
- **THEN** the game returns to its last working version, and the agent sees the problems

#### Scenario: Blocked release
- **WHEN** an agent exports a release that contains a file the license rules block
- **THEN** no release is made, and the agent sees which asset is blocked and why

### Requirement: Agents see only their games
The system SHALL let agents list, read and change only games made by agents and games the user shared with agents.

#### Scenario: The user's own game
- **WHEN** an agent asks for a game the user made and has not shared
- **THEN** the answer is the same as for a game that doesn't exist

#### Scenario: Shared game
- **WHEN** the user turns on sharing for a game
- **THEN** agents can read and change it until the user turns sharing off

### Requirement: Agents state the release intent
The system SHALL require an agent to say whether a new game is for commercial or non-commercial release, and SHALL NOT let an agent change it later.

#### Scenario: Intent is missing
- **WHEN** an agent creates a game without saying the intent
- **THEN** no game is made, and the answer names the two choices

### Requirement: Final decisions stay with the user
The system SHALL offer agents no way to publish, change settings or limits, read or set passwords and keys, approve assets that wait for approval, or confirm license conditions.

#### Scenario: Finished release
- **WHEN** an agent's export succeeds
- **THEN** the release waits on the Release tab, and only the user can upload it

#### Scenario: Assets wait for approval
- **WHEN** "Ask before making art and sound" is on and an agent's request plans new assets
- **THEN** the assets wait for the user, and the agent sees that they are waiting

### Requirement: Agents see how the game looks
The system SHALL give agents the screenshots from the last passing playtest of a game as pictures.

#### Scenario: Agent on another computer
- **WHEN** an agent that can't open the preview asks for the screenshots
- **THEN** it receives them in the answer, small enough for the whole answer to stay under 1 MB

### Requirement: Agent work is limited
The system SHALL run at most one agent request at a time, and SHALL refuse new work from agents after a daily number the user can change, 20 by default.

#### Scenario: Another game is being built
- **WHEN** an agent asks for work while another agent request is running
- **THEN** the call is refused as busy, names no game the agent can't see, and doesn't count toward the daily number

#### Scenario: Daily limit reached
- **WHEN** agents have used the day's requests
- **THEN** new work is refused with the time the limit resets, reading still works, and the user's own requests are not affected

### Requirement: The user stays first
The system SHALL show in the chat which agent made each request, and SHALL let an agent stop only requests made by agents.

#### Scenario: The user is changing the game
- **WHEN** an agent tries to stop or change a game while the user's own request is running
- **THEN** the call is refused, and the user's request continues

#### Scenario: The user looks at the chat
- **WHEN** the user opens a game an agent worked on
- **THEN** each agent message shows that agent's name, and the user can stop the work as usual

### Requirement: Answers leave out private details
The system SHALL leave out passwords, keys, the render host's address, file paths on the user's computer and the user's own messages from everything it sends to agents.

#### Scenario: Reading a game
- **WHEN** an agent reads a shared game
- **THEN** the answer contains none of those
