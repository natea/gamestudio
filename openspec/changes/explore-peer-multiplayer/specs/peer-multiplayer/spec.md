# Spec Delta

## Purpose

Lets two to four friends play a game together from an invite link, browser to browser, without the studio or the user running a server, while keeping every other game as isolated as it is today.

These requirements apply only if the spike in design.md ends in go.

## ADDED Requirements

### Requirement: Only the user can make a game multiplayer
A game SHALL be single-player and fully isolated unless the user marks it multiplayer in the studio. The coding agent MUST NOT be able to set or clear that mark.

#### Scenario: An unmarked game tries to reach a relay
- **WHEN** a game that is not marked multiplayer tries to open a connection to any outside address
- **THEN** the preview blocks it and the playtest reports it, as today

#### Scenario: The agent edits the mark
- **WHEN** the agent changes the multiplayer setting in the game's studio file
- **THEN** the change is undone, as for any protected file

### Requirement: A multiplayer game reaches only the listed relays
A game marked multiplayer SHALL be allowed to connect to the relay addresses on the studio's reviewed list and to no other outside address. Every other isolation rule MUST stay as it is for single-player games.

#### Scenario: A listed relay
- **WHEN** a marked game connects to a relay on the list
- **THEN** the connection is allowed in the preview and the playtest

#### Scenario: Any other address
- **WHEN** a marked game requests an address that is not on the list
- **THEN** the request is blocked and reported

### Requirement: Players join from an invite link
A multiplayer game SHALL let one player host and get a link, and SHALL let up to three others join by opening that link. Joining MUST need no account, no install and no code typed by hand.

#### Scenario: Two friends
- **WHEN** one player chooses to host and sends the link, and a friend opens it
- **THEN** both see the same game within 10 seconds and each sees the other's moves

#### Scenario: The connection can't be made
- **WHEN** the two browsers can't reach each other within 15 seconds
- **THEN** both players see a plain message saying so and suggesting another network, and the host's game keeps running

#### Scenario: A full room
- **WHEN** a fifth player opens the link
- **THEN** that player is told the game is full

### Requirement: The game works alone and survives a player leaving
A multiplayer game SHALL be playable by one player before anyone joins. When a guest leaves, the game MUST continue for the others. When the host leaves, the guests SHALL be told the host left.

#### Scenario: Nobody has joined yet
- **WHEN** a visitor opens the game without an invite link
- **THEN** the game can be started and played alone

#### Scenario: A guest closes the tab
- **WHEN** one of two guests leaves
- **THEN** the host and the other guest keep playing

### Requirement: The playtest plays with two pages
For a game marked multiplayer, the playtest SHALL run the single-player pass first, then open two pages, join them through the invite link, and report a problem when the pages do not see each other, when input in one does not change the other's state, or when the host stops after the guest leaves. The two-page pass MUST NOT depend on public servers.

#### Scenario: The guest's input does not arrive
- **WHEN** a key press in the guest's page changes nothing in the host's state
- **THEN** the playtest fails with a message that says the guest's input never reached the host

#### Scenario: No internet during the test
- **WHEN** the playtest runs on a computer that is offline
- **THEN** the two-page pass still runs, using a relay on that computer

### Requirement: People are told what leaves their computer
Before a game is marked multiplayer, the studio SHALL tell the user which relays the game will contact and that players' network addresses are visible to each other and to the relays. The game's invite screen SHALL tell players that their network address is shared with the people they play with. The store page text SHALL say the game needs the internet and how many players it takes.

#### Scenario: Turning multiplayer on
- **WHEN** the user turns multiplayer on for a game
- **THEN** the studio shows the relay list and the note about network addresses, and waits for the user to confirm

#### Scenario: The store page
- **WHEN** the store page is written for a multiplayer game
- **THEN** it says the game is for 2 to 4 players and needs an internet connection
