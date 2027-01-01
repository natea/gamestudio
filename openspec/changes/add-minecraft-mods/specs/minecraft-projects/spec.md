# Spec Delta

## Purpose

Lets a user make, test and download a Minecraft mod in Game Studio.

## ADDED Requirements

### Requirement: Start a Minecraft mod
The system SHALL let the user choose a Minecraft mod when starting a project, and SHALL make it for one named Minecraft version with the Fabric loader.

#### Scenario: Start a mod
- **WHEN** the user chooses Minecraft mod and describes it
- **THEN** a mod project is made that names its Minecraft version, and the coding agent starts on it

#### Scenario: The description asks for a mod
- **WHEN** the user leaves the choice to the studio and describes a Minecraft mod
- **THEN** the studio makes a mod project, not a web game

#### Scenario: Unsupported kind
- **WHEN** the user asks for a server plugin, or for a loader other than Fabric
- **THEN** the system says it can't build and test that yet, and makes nothing

### Requirement: Set up once, with consent
The system SHALL show what it will download and how much space it needs before setting up Minecraft tools, and SHALL NOT accept Minecraft's license for the user.

#### Scenario: First mod
- **WHEN** the user starts a first mod and the tools are missing
- **THEN** the studio lists the downloads and their size and waits for the user to agree

#### Scenario: Unsupported computer
- **WHEN** the studio runs on a computer where mod tests aren't supported
- **THEN** the Minecraft choice explains this and web games work as before

### Requirement: Test a mod in the game
The system SHALL accept a change to a mod only after the mod builds, its server tests pass, and its client test passes in the real game without a visible window. It SHALL refuse a mod that has no tests.

#### Scenario: A test fails
- **WHEN** a change fails any of these checks
- **THEN** the coding agent gets the problem to repair, and after its last try the mod returns to its last passing version

#### Scenario: Change is ready
- **WHEN** every check passes
- **THEN** the Play tab shows the client test's screenshots

### Requirement: Download the mod
The system SHALL offer the tested mod file for download from any browser that can open the studio, with the steps to play it on that computer.

#### Scenario: Studio and player on different computers
- **WHEN** the studio runs on one computer and the user opens it from another
- **THEN** the user can download the mod there and sees which Minecraft, Fabric loader and Fabric API versions it needs

### Requirement: Web games are unaffected
The system SHALL build, test and release web games as before.

#### Scenario: Existing web game
- **WHEN** the user opens a web game made before this change
- **THEN** it has no Minecraft skills, and its tabs, tests and releases work as before
