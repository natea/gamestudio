# Spec Delta

## Purpose

Lets a user play a mod in the real game from the studio's Play tab, and see a change there without installing anything.

## ADDED Requirements

### Requirement: Play the mod in the Play tab
The system SHALL run the real game with the mod's newest tested version on the studio's computer, and show it in the Play tab with picture, sound, keyboard and mouse. It SHALL start the game only when the user asks.

#### Scenario: Start playing
- **WHEN** the user chooses Play on a mod that passed its tests
- **THEN** the Play tab shows the game, already inside the mod's test world

#### Scenario: Look around
- **WHEN** the user clicks the game and moves the mouse
- **THEN** the view turns as it does in Minecraft, without stopping at the edge of the picture

#### Scenario: Leave the game
- **WHEN** the user presses the key that frees the mouse, which the page names
- **THEN** the mouse and keyboard work in the studio again

#### Scenario: The same game in a second tab
- **WHEN** a tab shows the game and the user opens the mod in another tab
- **THEN** the first tab keeps the game, and the second says so and offers to move it there

#### Scenario: Live play isn't possible
- **WHEN** the studio's computer or the browser can't do it
- **THEN** the Play tab says why, and the screenshots and the download stay

### Requirement: Pictures on a tab of their own
The system SHALL show a mod's test pictures on a Preview tab, apart from the Play tab. A web game SHALL NOT have that tab. The live game SHALL stay loaded while another tab is open.

#### Scenario: Look at a change
- **WHEN** a change passed its tests and the user opens Preview
- **THEN** it shows the pictures from that version's test

### Requirement: A change reaches the live game
The system SHALL replace a running game with the new version after a change passed its tests, in the same world. It SHALL keep the old version running while the change is made and tested.

#### Scenario: Change passed
- **WHEN** a change passes its tests while the mod is being played
- **THEN** the world is saved, the game restarts with the new version, and the player is back in that world

#### Scenario: Change failed
- **WHEN** a change fails its tests
- **THEN** the running game keeps the version it has

#### Scenario: The game doesn't start or ends by itself
- **WHEN** the new version stops before the player is in the world, or the game crashes
- **THEN** the Play tab says so, shows the reason from the game's log, and offers to start again or to send the reason to the agent

### Requirement: Keep a test world for each mod
The system SHALL keep one world for each mod between restarts and changes, and let the user start over with a fresh one. Going back to an older version SHALL NOT delete the world without the user's word.

#### Scenario: Come back later
- **WHEN** the user built something and plays again the next day
- **THEN** it is still there

#### Scenario: Start over
- **WHEN** the user asks for a fresh world and confirms
- **THEN** the old world is deleted and a new one is made

### Requirement: Only the user can see and control it
The system SHALL give the live game to browsers that hold the studio's link key, and to nobody else. It SHALL NOT offer the computer's desktop, files, clipboard or commands through it.

#### Scenario: Without the key
- **WHEN** a computer on the same network opens the game's address without the key
- **THEN** it gets nothing

#### Scenario: No Minecraft account
- **WHEN** the live game runs
- **THEN** it uses no Minecraft sign-in, and it plays only worlds on that computer

### Requirement: Share the computer
The system SHALL run at most one live game, limit its memory and frame rate, and stop it after ten minutes without input or a viewer, after saving the world.

#### Scenario: Forgotten game
- **WHEN** the user closes the page and doesn't return for ten minutes
- **THEN** the world is saved and the game is stopped

#### Scenario: Computer too hot
- **WHEN** the computer reaches the temperature at which WanGP pauses its work
- **THEN** the live game stops first, after saving the world, and the page says why
