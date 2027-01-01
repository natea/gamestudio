# Spec Delta

## Purpose

Lets the user speak a request instead of typing it, with a speech model on their own computer.

## ADDED Requirements

### Requirement: Speak a request
The system SHALL offer to record speech for a chat message and for a new game's description when a speech service is configured, and SHALL add the words to the box without sending them.

#### Scenario: Speak a change
- **WHEN** the user chooses Speak, talks, and chooses Stop listening
- **THEN** the words are added after any text already in the box, and can be edited before sending

#### Scenario: No speech service
- **WHEN** no speech service is configured
- **THEN** no Speak button is shown

### Requirement: Length of a recording
The system SHALL stop a recording by itself after 5 minutes, and SHALL refuse a longer one.

#### Scenario: Five minutes pass
- **WHEN** the user has been speaking for 5 minutes
- **THEN** the recording stops and its words are added to the box

### Requirement: The microphone is let go
The system SHALL use the microphone only between Speak and the end of the recording, and SHALL show the time while it listens.

#### Scenario: Leave while listening
- **WHEN** the user leaves the game or the form while recording
- **THEN** the microphone is turned off and nothing is written down

### Requirement: Recordings stay private
The system SHALL send recordings only to the configured speech service, and SHALL NOT keep them.

#### Scenario: After a recording
- **WHEN** the words have been added to the box
- **THEN** no file with the recording exists in the studio or the game

#### Scenario: No key
- **WHEN** a recording arrives without the studio's key
- **THEN** it is refused and does not reach the speech service

### Requirement: Say what went wrong
The system SHALL say so when nothing was heard, when the microphone is not allowed, and when the speech service does not answer.

#### Scenario: Silence
- **WHEN** the recording is silent
- **THEN** the page says nothing was heard, and the box is unchanged

#### Scenario: Microphone not allowed
- **WHEN** the browser refuses the microphone
- **THEN** the page says to allow it for this page

#### Scenario: Speech service is down
- **WHEN** the speech service does not answer
- **THEN** the page says so and the user can go on typing

### Requirement: A secure address for the microphone
The system SHALL also serve a shared studio and its games over HTTPS when it has a certificate, and SHALL keep the plain address working.

#### Scenario: Open from another computer
- **WHEN** the user opens the plain shared address and a secure one exists
- **THEN** Speak is a link that opens the secure address, already signed in

#### Scenario: Play a game at the secure address
- **WHEN** the user opens a game in the studio at its secure address
- **THEN** the game loads and plays there too

#### Scenario: The certificate is renewed
- **WHEN** a new certificate arrives
- **THEN** it is used at the same address without restarting the studio

#### Scenario: No certificate
- **WHEN** no certificate can be had
- **THEN** the studio works as before at its plain address
