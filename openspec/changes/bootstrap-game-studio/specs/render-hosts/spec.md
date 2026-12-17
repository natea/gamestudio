# Spec Delta

## Purpose

Connects the studio to a WanGP machine run by the user, on the same computer or over a network, and reports clearly whether it is able to generate assets.

## ADDED Requirements

### Requirement: Connect a render host
The system SHALL let the user add a WanGP host by address and credential, and SHALL verify it before saving it as ready.

#### Scenario: Host is ready
- **WHEN** the user adds a reachable host running a supported version with Deepy Prime available
- **THEN** the system marks the host ready and shows its WanGP version and GPU

#### Scenario: Host cannot run Deepy Prime
- **WHEN** the host is reachable but set to Deepy Zero or has no language model ready
- **THEN** the system marks it not ready and states the setting that needs to change

#### Scenario: Version mismatch
- **WHEN** the host runs a WanGP version the studio has not been tested with
- **THEN** the system warns the user and names the tested version

### Requirement: Protect remote connections
The system SHALL refuse to send a credential to a non-local host over an unencrypted connection unless the user confirms the network is private.

#### Scenario: Public address over plain HTTP
- **WHEN** the user adds a public address that starts with http://
- **THEN** the system refuses the connection and explains that HTTPS is needed

### Requirement: Keep credentials out of projects
The system SHALL keep host credentials outside project folders, logs, exports and agent conversations.

#### Scenario: Share a project
- **WHEN** the user exports or publishes a project
- **THEN** no host address or credential appears in the output

### Requirement: Host loss does not block building
The system SHALL keep game building available when the render host is unreachable.

#### Scenario: Host goes offline
- **WHEN** the host stops responding during a job
- **THEN** the job shows as disconnected, the game stays playable, and the job's state is checked again when the host returns

### Requirement: Rendering carries no charge
The system SHALL NOT charge for, meter for payment, or resell access to a WanGP host.

#### Scenario: User generates an asset
- **WHEN** the user submits an asset job to a host
- **THEN** the job runs without any payment, credit or subscription step

### Requirement: Disclose WanGP
The system SHALL state in its documentation and About screen that asset generation uses WanGP, with a link to the project and its license.

#### Scenario: Read the About screen
- **WHEN** the user opens the About screen
- **THEN** it names WanGP, links to it, and does not imply endorsement by its author
