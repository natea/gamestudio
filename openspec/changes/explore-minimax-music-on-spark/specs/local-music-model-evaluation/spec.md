# Spec Delta

## Purpose

Decides, with evidence, whether a music model the user can run on their own render host may make game music for the studio, and keeps the shared render host safe while that is found out.

## ADDED Requirements

### Requirement: A music model is classified before the studio uses it
A music model SHALL have an entry in the studio's model policy, with class `allowed`, `conditional` or `blocked`, before any file it makes can be used in a game. A `conditional` entry MUST list each condition in plain words, including any text a commercial game has to display. An unreviewed music model SHALL be treated as blocked.

#### Scenario: MiniMax-Music3 after the licence review
- **WHEN** a file made by MiniMax-Music3 is checked against the model policy
- **THEN** the policy reports it as `conditional`, and the conditions say that a commercial game must show "MiniMax-Music3" in its user interface and that MiniMax's written permission is needed above US$20 million of yearly revenue

#### Scenario: A music model nobody has reviewed
- **WHEN** a music file names a model that has no entry in the policy
- **THEN** the policy reports it as blocked, as it does for pictures

### Requirement: A spike records measured evidence or the exact failure
A spike on a candidate music model SHALL record, for each install route tried on the user's render host, whether it installed and either the exact failing step with its error or the measurements in the scenarios below. Each number MUST come with the command that produced it, and anything not checked MUST be stated as not checked.

#### Scenario: The model runs
- **WHEN** a route generates a 30 second instrumental track on the render host
- **THEN** the findings give its peak memory, its time with and without model loading, its format and sample rate, whether it has no vocals, whether its end joins its start without an audible gap or jump, the commands used, and where the sample tracks are kept

#### Scenario: The model does not run
- **WHEN** every route fails on the render host
- **THEN** the findings give, for each route, the step that failed and its error text, and no measurement is reported as if it had been taken

### Requirement: Testing never endangers the shared render host
A spike on the render host SHALL keep its files and Python environment in its own folder, SHALL NOT change, stop or restart WanGP, and SHALL NOT run a heavy load while WanGP is rendering. Every heavy run MUST have a time limit and MUST stop itself before available memory falls to the level at which WanGP's own guard stops WanGP. Free disk space MUST be checked, and the download size stated, before any large download.

#### Scenario: WanGP starts a job during a test
- **WHEN** WanGP begins using the GPU while a test is waiting to start
- **THEN** the test does not start until WanGP is idle again

#### Scenario: Memory runs low
- **WHEN** available memory on the render host drops below the spike's floor while a test runs
- **THEN** the test stops itself, records why, and WanGP keeps running

### Requirement: A recommendation compares with the current music model
The spike's recommendation SHALL compare the candidate with the music model the studio already uses, on licence, time per 30 second loop, memory, instrumental output and loop quality, and SHALL say whether a studio music maker should be built, and who must act next.

#### Scenario: The user reads the recommendation
- **WHEN** the spike is finished
- **THEN** design.md says go, go with limits, or no-go, why, and what the user has to decide or do
