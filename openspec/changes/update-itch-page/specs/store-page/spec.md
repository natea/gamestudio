# Spec Delta

## Purpose

Prepares a game's itch.io page in the studio and saves it to itch.io once the user confirms.

## ADDED Requirements

### Requirement: Prepare the page in the studio
The system SHALL keep a game's page details with the project, SHALL let the coding agent draft the text, and SHALL let the user edit every field.

#### Scenario: Draft the text
- **WHEN** the user asks for the page to be written
- **THEN** the short text, description, genre and tags are filled in from the game and can be edited

#### Scenario: The user's edits are kept
- **WHEN** the user has edited a field and asks for a new draft
- **THEN** the system asks before replacing the edited field

### Requirement: Take pictures of the game
The system SHALL take screenshots and a cover from the running game, and SHALL accept the user's own pictures instead.

#### Scenario: Named moments
- **WHEN** the game offers named moments
- **THEN** the system takes one picture of each and the user chooses which to use

#### Scenario: No named moments
- **WHEN** the game offers none
- **THEN** the system offers pictures from the latest playtest

### Requirement: Answer the AI questions from records
The system SHALL fill in itch.io's AI disclosure from the project's asset records, and SHALL require the user to confirm the answer about text.

#### Scenario: Generated art, sound and code
- **WHEN** a game uses generated pictures and sound
- **THEN** graphics, sound and code are marked and the models are named

#### Scenario: Text not confirmed
- **WHEN** the user has not answered whether the game's text was written with AI
- **THEN** the page can't be saved to itch.io yet

### Requirement: Sign in without giving the studio a password
The system SHALL have the user sign in on itch.io's own page in a separate browser profile, and SHALL NOT ask for, read or store the password.

#### Scenario: First use
- **WHEN** no session exists and the user updates a page
- **THEN** a browser window opens on itch.io's login page and the update continues after the user signs in

#### Scenario: Sign out
- **WHEN** the user signs out of itch.io in the studio
- **THEN** the browser profile and its session are deleted

#### Scenario: Coding agents have no access
- **WHEN** a coding agent runs
- **THEN** the studio gives it neither the session nor its location

### Requirement: Save only what the user confirmed
The system SHALL show the current and new value of each changed field and save only after the user confirms the named project. It SHALL NOT change price, visibility or publishing state, and SHALL NOT remove pictures that are already on the page.

#### Scenario: Page was edited on itch.io
- **WHEN** a field on itch.io differs from what the studio last saved
- **THEN** the confirmation points it out and lets the user keep it

#### Scenario: Draft stays a draft
- **WHEN** the user updates a draft page
- **THEN** the page is still a draft afterwards

#### Scenario: Pictures already on the page
- **WHEN** the page has screenshots and the user adds more
- **THEN** the new ones are added and the old ones stay

### Requirement: Check the result and fail safely
The system SHALL reload the page's form after saving and report any value that did not stick. It SHALL save nothing when the form is not as expected.

#### Scenario: A tag is dropped
- **WHEN** itch.io drops a tag without a message
- **THEN** the system names the tag that is missing

#### Scenario: The form changed
- **WHEN** an expected field can't be found
- **THEN** nothing is saved and the user gets the text and pictures to fill in by hand

### Requirement: Warn about an out-of-date release
The system SHALL say when the game has changed since its release was made or uploaded.

#### Scenario: Renamed after release
- **WHEN** the user makes a release and then changes the game's title
- **THEN** the Release tab says the release is older than the game before anything is uploaded

### Requirement: Rename a game
The system SHALL let the user rename a game, and SHALL use the new name in the credits, AI disclosure and page. The project's id and folder SHALL stay the same.

#### Scenario: New name in the credits
- **WHEN** the user renames a game and makes a release
- **THEN** the credits and disclosure show the new name
