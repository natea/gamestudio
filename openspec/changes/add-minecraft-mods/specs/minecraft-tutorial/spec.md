# Spec Delta

## Purpose

Teaches a user, inside the studio, how to make, play and release a Minecraft mod and what each Minecraft skill is for.

## ADDED Requirements

### Requirement: Guide inside the studio
The system SHALL include a Minecraft guide that opens from the home page and from every mod, and works without an internet connection.

#### Scenario: Open from a mod
- **WHEN** the user opens the guide while a change is being made
- **THEN** the guide opens, the work continues, and closing it returns to the same mod

### Requirement: From idea to playing
The guide SHALL cover, in order: describing a mod, asking for a change, installing Fabric, putting the mod in the game, trying it in a Creative world, and releasing it. It SHALL explain each step without assuming that the user codes or knows Minecraft's controls.

#### Scenario: First-time player
- **WHEN** a user who has never used mods follows the guide
- **THEN** it tells them how to find the new item in the Creative inventory and how to place a creature with a spawn egg

### Requirement: Every skill explained
The guide SHALL list every included Minecraft skill with what it is for, an example request, and whether the studio can build and test the result.

#### Scenario: Try an example
- **WHEN** the user chooses an example for a skill the studio can build with
- **THEN** its text is put in the message box for the user to change or send, and nothing is sent by itself

#### Scenario: A skill the studio can't build with
- **WHEN** the user reads about a server skill such as `minecraft-essentials-ops`
- **THEN** the guide says the studio can't run or test servers, and where that skill is useful instead

#### Scenario: A skill is added later
- **WHEN** a Minecraft skill is included without an entry in the guide
- **THEN** the studio's own tests fail and name it

### Requirement: The guide tells the truth about stores
The guide SHALL say that no GitHub repository is needed, that Modrinth doesn't list AI-written mods publicly, and that mods can't be sold.

#### Scenario: Read about releasing
- **WHEN** the user opens the release part
- **THEN** it says what each site allows for a mod made in the studio, links to each site's rules, and gives the date they were checked
