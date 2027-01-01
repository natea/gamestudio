# Spec Delta

## Purpose

Lets the user look through a game's assets on the Assets tab: see each version's preview clearly, without waiting for previews that are out of sight, and narrow the list to one type.

## ADDED Requirements

### Requirement: A preview loads when it is near the screen
The system SHALL fetch an asset version's preview only once its place on the page is on the screen or close enough to be scrolled to soon, and SHALL show "Loading…" in its place until then.

#### Scenario: Opening a long list
- **WHEN** the user opens the Assets tab of a game with 40 made sprites in a window that fits a few of them
- **THEN** the previews on the screen and a little below it are shown, and the previews at the far end of the list have not been fetched

#### Scenario: Scrolling to the end
- **WHEN** the user scrolls to the last asset in that list
- **THEN** its preview is fetched and shown

#### Scenario: Loaded ahead of the scroll
- **WHEN** the first screen of previews has loaded and the user has not scrolled
- **THEN** at least one preview below the bottom edge of the window is already shown

### Requirement: A loaded preview stays loaded
The system SHALL keep a preview that has been shown for as long as the Assets tab stays open, whether or not it is still near the screen.

#### Scenario: Scrolling back up
- **WHEN** the user scrolls to the end of a long list and back to the top
- **THEN** the previews at the top are still shown, without "Loading…" in between

### Requirement: Previews are shown on a light background
The system SHALL show picture, sprite, texture and 3D model previews on a light background in both the light and the dark theme, with a pattern that shows through where a picture is transparent.

#### Scenario: Dark sprite in the dark theme
- **WHEN** the page uses the dark theme and an asset is a nearly black sprite with a transparent background
- **THEN** the sprite stands out against a light checked background

#### Scenario: 3D model
- **WHEN** a 3D model's preview is shown in either theme
- **THEN** the model is drawn on a light background

### Requirement: The list can be narrowed to one type
The system SHALL offer, on the Assets tab of a game with more than one asset type, one choice per type the game has plus "All", each with the number of assets it covers, and SHALL list only the assets of the chosen type. "All" is chosen to begin with.

#### Scenario: Only the sound effects
- **WHEN** a game has one sprite, one piece of music and one sound effect, and the user chooses "Sound effects"
- **THEN** only the sound effect is listed, and "Sound effects" is marked as chosen

#### Scenario: Counts
- **WHEN** the user opens the Assets tab of that game
- **THEN** the choices read "All 3", "Sprites 1", "Music 1" and "Sound effects 1"

#### Scenario: Back to all
- **WHEN** the user chooses "All" after choosing a type
- **THEN** every asset is listed again

#### Scenario: One type only
- **WHEN** every asset in the game is a sprite
- **THEN** no choice of type is offered

#### Scenario: The chosen type disappears
- **WHEN** the user has chosen "Music" and the game's only piece of music is removed
- **THEN** every remaining asset is listed

### Requirement: Making assets follows the chosen type
The system SHALL, while one type is chosen, make only assets of that type from the Assets tab's "Make N assets" button, and SHALL count only those in the button's number.

#### Scenario: Make only the sprites
- **WHEN** three sprites and two sound effects are waiting to be made, and the user chooses "Sprites"
- **THEN** the button reads "Make 3 assets", and pressing it starts the three sprites and neither sound effect
