# Spec Delta

## Purpose

Turns a large picture into a small one that looks like Minecraft's own art, and says so when a picture can't be read at that size.

## ADDED Requirements

### Requirement: Minecraft-sized pixel art
The system SHALL turn a large picture into a square PNG of 16×16 or 32×32 pixels with a small set of colors. 16×16 SHALL be the start. The same picture and settings SHALL always give the same result.

#### Scenario: Item
- **WHEN** a picture of an item is turned into pixel art
- **THEN** the subject fills the square as far as its shape allows, and every pixel is either fully solid or fully clear

#### Scenario: Block
- **WHEN** a picture for a solid block is turned into pixel art
- **THEN** every pixel is solid, and the picture covers the whole square

### Requirement: Refuse a picture that can't be read
The system SHALL check each result and SHALL NOT put it in use by itself when too little of the subject is left. It SHALL say what is wrong and what can be tried.

#### Scenario: Thin subject
- **WHEN** a thin bow loses most of its string and limbs at 16×16
- **THEN** the picture isn't put in use, and the user can choose 32×32, a new picture, or this one anyway

#### Scenario: Good subject
- **WHEN** a chunky subject such as a fox or a bush is turned into pixel art
- **THEN** it passes the check

### Requirement: Warn about block seams
The system SHALL check whether the opposite edges of a block picture fit together, and SHALL warn the user when they don't.

#### Scenario: Visible seam
- **WHEN** the left and right edges of a block picture differ strongly
- **THEN** the Assets tab shows the picture repeated three by three, with a warning that a wall of these blocks will show lines

### Requirement: Show the real result
The system SHALL show the original picture beside the pixel version, enlarged without blur.

#### Scenario: Looking at a picture
- **WHEN** the user opens a mod's picture on the Assets tab
- **THEN** both are shown, and the pixel version has sharp square pixels

### Requirement: Change the size without a new picture
The system SHALL keep the large original, and SHALL make another size from it without using a maker.

#### Scenario: From 16 to 32
- **WHEN** the user changes a picture from 16×16 to 32×32
- **THEN** a new version is made from the kept original at no cost, and tested like any new version
