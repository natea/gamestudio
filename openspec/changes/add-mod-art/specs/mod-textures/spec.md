# Spec Delta

## Purpose

Lets a mod have its own item and block pictures, made by AI or supplied by the user, and keeps them approved, tested and honestly labelled.

## ADDED Requirements

### Requirement: Plan the pictures a mod needs
The system SHALL let the coding agent list the item and block pictures a mod needs, each with its purpose, a description and the item or block it belongs to. The agent SHALL NOT be able to make pictures or spend money itself.

#### Scenario: New item
- **WHEN** the user asks for a mod with a new item that looks like nothing in Minecraft
- **THEN** the mod's Assets tab lists a picture for that item, waiting for the user

#### Scenario: Minecraft's own picture is enough
- **WHEN** the user asks for an item that should look like an existing one
- **THEN** the mod names Minecraft's own picture, and no picture is planned

#### Scenario: Unsupported kind of art
- **WHEN** the request needs a creature skin, an animated picture or a new sound
- **THEN** the agent uses one of Minecraft's own and tells the user that it did

### Requirement: The mod works before its pictures are made
The system SHALL give every planned picture a plain stand-in, so the mod can be built, tested and played while pictures are missing.

#### Scenario: Nothing approved yet
- **WHEN** the agent finishes a mod whose pictures aren't made
- **THEN** the mod passes its tests with stand-ins, and the Assets tab says which pictures are stand-ins

### Requirement: Make pictures with the chosen maker
The system SHALL make a mod's pictures with the maker the user chose for pictures, under the same approval, price, spending limit and model rules as for web games.

#### Scenario: Paid maker
- **WHEN** pictures are made with Higgsfield
- **THEN** the price is shown first, and nothing is sent until the user approves

#### Scenario: No maker available
- **WHEN** no maker is set up or reachable
- **THEN** the Assets tab says so, the mod keeps its stand-ins, and the user can still supply pictures

### Requirement: Use the user's own picture
The system SHALL let the user supply a picture for an item or block, and SHALL ask for its license before using it. A file attached to a chat request SHALL NOT enter the mod by itself.

#### Scenario: Own picture
- **WHEN** the user supplies a picture and its license for an item
- **THEN** it becomes that item's picture, recorded as supplied by the user

#### Scenario: Already pixel art
- **WHEN** the user supplies a picture that already has the chosen size, such as 16×16
- **THEN** it is used without changing a pixel

### Requirement: Test each new picture in the game
The system SHALL put a picture in use only after the mod passes its checks with it. If the checks fail, the mod SHALL keep what it had.

#### Scenario: Passing
- **WHEN** a picture arrives and the mod passes
- **THEN** the picture is in use, a checkpoint is saved, and the Play tab shows new screenshots

#### Scenario: Failing
- **WHEN** the mod fails with the new picture
- **THEN** the earlier picture returns, the new one is kept as an unused version, and the user sees why

#### Scenario: Several pictures together
- **WHEN** several pictures arrive while a test is waiting or running
- **THEN** those not yet tested are tested together in one run

#### Scenario: One of several fails
- **WHEN** a run with several new pictures fails
- **THEN** none of them is in use, and the user can try each one again separately

### Requirement: Go back to an earlier picture
The system SHALL keep every version of a picture and let the user ask for a new one or return to an earlier one.

#### Scenario: Earlier version
- **WHEN** the user picks an earlier version
- **THEN** it is tested and put in use like a new picture, and nothing is made or paid for

### Requirement: Release with honest pictures
The system SHALL refuse to release a mod that still has stand-ins, and SHALL prepare the AI disclosure from the records of the pictures in use.

#### Scenario: Stand-in left
- **WHEN** the user makes a release and a picture is still a stand-in
- **THEN** no release is made, and the system names the picture

#### Scenario: Only the user's pictures
- **WHEN** every picture in use was supplied by the user
- **THEN** the disclosure doesn't claim AI-made pictures, and still covers the code

#### Scenario: AI-made picture in use
- **WHEN** at least one picture in use was made by AI
- **THEN** the disclosure says so

#### Scenario: Mod's icon or page
- **WHEN** the user prepares a mod's icon or store page
- **THEN** AI-made pictures are not offered there
