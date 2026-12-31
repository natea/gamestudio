# Spec Delta

## Purpose

Lets a user share a game as one HTML file that opens with a double-click and needs no web server and no internet, without weakening any release check.

## ADDED Requirements

### Requirement: A game can be exported as one file
The studio SHALL offer a One file export that writes a single HTML file holding the game's code, styles, every asset the game uses and its credits. The file MUST play when opened from disk, with no other file beside it and no network connection.

#### Scenario: Opening the file
- **WHEN** the user exports One file and double-clicks it on a computer with no internet
- **THEN** the game loads with its pictures, models and sounds and plays as it does in the studio

#### Scenario: Nothing else is written
- **WHEN** the export finishes
- **THEN** exactly one file was added at the place the user chose

### Requirement: The same checks as a folder release
A One file export SHALL run the licence check, the build and a playtest, and MUST write nothing when any of them fails. The playtest SHALL play the exact file that will be handed over, opened from disk.

#### Scenario: A blocked asset
- **WHEN** the game uses an asset that blocks a release
- **THEN** the One file export is refused with the same reasons as the folder export

#### Scenario: The file does not play
- **WHEN** the exported file fails its playtest
- **THEN** no file is left at the target and the user sees the playtest's problems

### Requirement: The file reaches for nothing outside itself
The exported file MUST NOT request any address other than data it carries. The playtest SHALL report any such request as a problem.

#### Scenario: A library that loads an extra file
- **WHEN** the game's code asks for a separate file at run time
- **THEN** the export fails and names the address that was asked for

### Requirement: Credits and disclosure travel with the file
The file SHALL contain the same credits as a folder release, reachable from a Credits link inside the game, and the export SHALL give the user the same AI disclosure text.

#### Scenario: Reading the credits offline
- **WHEN** the receiver clicks Credits in the file
- **THEN** the engine's licence, the models' notices and any library licences are shown without leaving the file

### Requirement: The user sees how big the file is
After a One file export the studio SHALL show the file's size and its largest assets. Above 25 MB it SHALL warn that many email services will refuse it. It MUST NOT block the export for size.

#### Scenario: A game with long music
- **WHEN** the exported file is 31 MB
- **THEN** the studio shows the size, lists the music track as the largest part, and shows the email warning

### Requirement: Other exports are unchanged
Adding the One file export MUST NOT change what a folder export or an itch.io upload contains.

#### Scenario: A folder export after a One file export
- **WHEN** the user exports One file and then a folder
- **THEN** the folder holds the same files as it would have before this change
