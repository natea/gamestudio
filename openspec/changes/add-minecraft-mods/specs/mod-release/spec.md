# Spec Delta

## Purpose

Prepares a tested mod for players and sends it to CurseForge or Modrinth once the user confirms.

## ADDED Requirements

### Requirement: Make a mod release
The system SHALL make a release from a passing version of the mod, test the exact file that will be sent, and give it a version number, the Minecraft version it is for, a changelog and a license. It SHALL work without a GitHub account or repository.

#### Scenario: Release made
- **WHEN** the user makes release 1.1.0 of a mod for Minecraft 26.4.1
- **THEN** the release holds one mod file with version `1.1.0+26.4.1` and a changelog for 1.1.0, and both can be downloaded

#### Scenario: Something is missing
- **WHEN** the changelog has no entry for the version, the mod has no license, or a test fails
- **THEN** no release is made and the system says what to fix

#### Scenario: Mod changed afterwards
- **WHEN** the mod changes after the release was made
- **THEN** the Release tab says the release is older than the mod

### Requirement: Upload on confirmation
The system SHALL upload only after the user confirms the site, the project's name as read from the site or typed by the user, the version and the file. It SHALL declare the Minecraft version, the loader, where the mod runs and its required mods, and SHALL NOT change the page's visibility.

#### Scenario: Confirmed upload
- **WHEN** the user confirms and the site accepts the file
- **THEN** the system shows the site, version and link, and says whether the site still has to review it

#### Scenario: Upload refused
- **WHEN** the site refuses the file
- **THEN** the system shows the site's reason and does not report the mod as released

#### Scenario: No answer from the site
- **WHEN** the connection ends before the site answers
- **THEN** the system says the result is unknown, links to the page to check, and does not send the file again by itself

#### Scenario: Two sites
- **WHEN** one site accepts the release and the other refuses it
- **THEN** each result is shown separately and only the refused one can be tried again

### Requirement: Respect Modrinth's AI rule
The system SHALL upload a mod to Modrinth only when the project there is a draft, private or unlisted, and not waiting to become public. It SHALL read this from Modrinth right before each upload.

#### Scenario: Public project
- **WHEN** the Modrinth project is public or asks to become public
- **THEN** nothing is sent, and the system explains the rule, links to it and suggests unlisted or CurseForge

#### Scenario: Unlisted project
- **WHEN** the project is unlisted
- **THEN** the upload can be confirmed, and the confirmation says that search won't show the mod

### Requirement: CurseForge release stays in the user's hands
The system SHALL ask whether a CurseForge file goes live when CurseForge approves it or waits for the user, and SHALL start with waiting.

#### Scenario: Default
- **WHEN** the user confirms an upload without changing this
- **THEN** the approved file stays hidden until the user releases it on CurseForge

### Requirement: Honest about AI
The system SHALL prepare the AI disclosure from its own records, and SHALL NOT offer AI-made pictures for a mod's page. Screenshots from the real game SHALL be allowed.

#### Scenario: Modrinth disclosure
- **WHEN** the user prepares a Modrinth upload
- **THEN** the system lists which AI disclosures to tick there, and the upload waits until the user says they are ticked

### Requirement: Keep tokens safe
The system SHALL keep each site's token where it keeps its other secrets, SHALL NOT show it again after it is saved, and SHALL NOT put it in a project, a log, a build or a coding agent's environment.

#### Scenario: Agent runs
- **WHEN** a coding agent or a mod's build runs
- **THEN** neither token is in its environment or its project

#### Scenario: Remove a token
- **WHEN** the user removes a token in Settings
- **THEN** uploads to that site stop until a new one is entered
