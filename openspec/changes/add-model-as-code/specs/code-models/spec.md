# Spec Delta

## Purpose

Lets a 3D game describe hard-surface models in its own code and have the build turn them into game-ready files, so a game can have exact, editable props without a model service.

## ADDED Requirements

### Requirement: Models described in code
A 3D game SHALL be able to describe a model as a text file in its `models/` folder, named by the model's asset id. It MAY add a second file for the same id that bakes shading onto that model.

#### Scenario: Agent adds a crate
- **WHEN** the agent writes `models/crate.sculta` in a 3D game
- **THEN** the next build makes a model with the id `crate`

#### Scenario: Optional shading step
- **WHEN** `models/crate.hull` exists next to `models/crate.sculta`
- **THEN** the build bakes ambient occlusion onto the crate, and the game gets the baked version

### Requirement: Built with the game
The game's build SHALL turn every model file into a game-ready model before it builds the game. It SHALL do this offline, with tools pinned by the project.

#### Scenario: Normal build
- **WHEN** the studio or the agent runs the game's build
- **THEN** every model in `models/` is rebuilt, and the game's output contains each one as a GLB

#### Scenario: No network
- **WHEN** the build runs with no network access
- **THEN** the models still build

### Requirement: Model errors fail the build
A model file that doesn't parse, or that fails its own checks, SHALL fail the game's build. The error SHALL name the file and give the tool's message.

#### Scenario: Syntax error
- **WHEN** `models/crate.sculta` has an error on line 4
- **THEN** the build fails, and its output names `models/crate.sculta`, line 4 and the error, so the build check treats it like a type error

### Requirement: Preview for checking
The build SHALL write a picture of each code-built model, showing it from several sides, somewhere the agent can read and outside the shipped game.

#### Scenario: Agent checks its model
- **WHEN** the build finishes
- **THEN** a preview picture of each model exists in the project, and the game's output doesn't include it

### Requirement: Loaded like any model
The game SHALL load a code-built model through the same call it uses for other models. The model SHALL stand on the ground, centred, and keep its named parts and materials.

#### Scenario: Game uses the crate
- **WHEN** game code asks for model `crate` and `models/crate.sculta` exists
- **THEN** it gets the code-built crate, standing on y = 0, with its parts named as in the file

### Requirement: Code-built ids take precedence over generated ones
When an id has both a code-built model and a generated asset, the game SHALL use the code-built model. Code-built ids SHALL stay out of the asset plan, so the studio doesn't offer to generate them.

#### Scenario: Both exist
- **WHEN** the project has a generated `crate` asset and `models/crate.sculta`
- **THEN** the game shows the code-built crate

#### Scenario: Switching back to generated
- **WHEN** the agent deletes `models/crate.sculta` and adds `crate` to the asset plan
- **THEN** the game shows the generated crate, or a placeholder until one exists

### Requirement: Nothing extra in the shipped game
The released game SHALL contain the built models but not the modeling tools, their source files or the previews.

#### Scenario: Release
- **WHEN** the studio builds a release of a game with code-built models
- **THEN** the release contains the GLBs and no modeling tool code, `.sculta` or `.hull` files, or preview pictures
