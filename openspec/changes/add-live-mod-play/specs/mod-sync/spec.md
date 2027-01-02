# Spec Delta

## Purpose

Brings the newest tested version of chosen mods to the computers where people play them.

## ADDED Requirements

### Requirement: The user chooses what goes where
The system SHALL send a mod to another computer only after the user chose that mod for it. It SHALL say, before the first one, that a mod is a program that runs on that computer.

#### Scenario: Choose a mod
- **WHEN** the user turns on a mod for a computer
- **THEN** its newest tested version is put in that computer's folder, with the Fabric API version it needs

#### Scenario: Not chosen
- **WHEN** a mod isn't turned on for a computer
- **THEN** nothing of it is sent there

### Requirement: Only tested versions
The system SHALL replace a mod's file there only with a version that passed its tests, as a whole file, and SHALL leave exactly one version of each mod.

#### Scenario: Change passed
- **WHEN** a chosen mod passes its tests after a change
- **THEN** the new file replaces the old one, and the studio says Minecraft must be restarted on that computer

#### Scenario: Minecraft is running there
- **WHEN** the new file arrives while somebody plays
- **THEN** the game goes on with the old version until it is restarted

### Requirement: Leave other mods and worlds alone
The system SHALL use a Minecraft folder of its own on the other computer, and SHALL NOT change that computer's usual mods, worlds or settings.

#### Scenario: A player with other mods
- **WHEN** the computer already has Minecraft with mods
- **THEN** those stay as they are, and the studio's mods are in a separate installation of the launcher

#### Scenario: Turn a mod off
- **WHEN** the user turns a mod off for a computer
- **THEN** the studio first warns that its items disappear from worlds there, and then removes only that mod's file

### Requirement: The other computer gets no way in
The system SHALL send files one way. The other computer SHALL NOT get a login to the studio's computer, the studio's link key, or any other of its files.

#### Scenario: A file is changed on the other computer
- **WHEN** somebody adds or changes a file in the synced folder there
- **THEN** nothing changes on the studio's computer

### Requirement: Say whether it arrived
The system SHALL show, for each computer, whether it has the newest version and when it was last seen.

#### Scenario: Mac asleep
- **WHEN** the other computer is off
- **THEN** the studio says it is waiting, and the mod arrives once that computer is back
