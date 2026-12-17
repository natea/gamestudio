# Spec Delta

## Purpose

Records how every asset was made and stops assets with incompatible terms from reaching a commercial release.

## ADDED Requirements

### Requirement: Record provenance
The system SHALL record for every asset its source, prompt, date, and every model and processing step used, including texturing and background removal.

#### Scenario: Textured 3D model
- **WHEN** a 3D model is imported
- **THEN** its record names the shape model, the texturing model and the model that made its reference image

#### Scenario: User-supplied file
- **WHEN** the user adds their own file
- **THEN** the system records it as user-supplied and asks for its license

### Requirement: Classify models by terms
The system SHALL classify each model as allowed, conditional or blocked for commercial release, with a link to its license and the date it was reviewed.

#### Scenario: Model is not classified
- **WHEN** an asset was made with a model that has no classification
- **THEN** the system treats it as blocked for commercial release

#### Scenario: Conditional model
- **WHEN** a model's license has a revenue limit, registration step or territory limit
- **THEN** its assets stay blocked until the user confirms that each condition is met, and the confirmation is recorded

### Requirement: Set release intent per project
The system SHALL mark each project as commercial or non-commercial, with commercial as the default.

#### Scenario: New project
- **WHEN** a project is created without a stated intent
- **THEN** asset jobs request only models that are allowed, or conditional with confirmed conditions

### Requirement: Verify the models actually used
The system SHALL check the models reported for each finished asset against the project's intent, regardless of what the job requested.

#### Scenario: Agent chose a blocked model
- **WHEN** Deepy Prime returns an asset made with a blocked model in a commercial project
- **THEN** the asset is quarantined, does not enter the game, and the user is told why

#### Scenario: Models cannot be determined
- **WHEN** the host cannot report how an asset was made
- **THEN** the asset is quarantined

### Requirement: Re-check after a policy change
The system SHALL re-evaluate existing assets when a model's classification or a project's intent changes.

#### Scenario: Project becomes commercial
- **WHEN** the user changes a non-commercial project to commercial
- **THEN** the system lists every asset that must be replaced before release
