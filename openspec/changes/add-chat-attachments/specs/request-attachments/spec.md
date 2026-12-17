# Spec Delta

## Purpose

Lets the user attach files to a chat message, such as screenshots, reference pictures and sounds, and makes sure the coding agent receives them without them entering the game.

## ADDED Requirements

### Requirement: Attach files to a message
The system SHALL accept files in the chat box by pasting, by dropping them on the chat, and through a file picker, and SHALL send them with the next message.

#### Scenario: Paste a screenshot
- **WHEN** the user pastes a picture from the clipboard into the chat box
- **THEN** the picture appears as a chip with a thumbnail under the box, ready to send

#### Scenario: Drop several files
- **WHEN** the user drops a picture and a sound file onto the chat
- **THEN** both appear as chips, and each can be removed before sending

#### Scenario: Files without text
- **WHEN** the user sends attached files with an empty message box
- **THEN** the message is sent with the files alone

### Requirement: Limits on attachments
The system SHALL refuse a file larger than 25 MB, an empty file, and more than 10 files on one message, and SHALL say which limit was reached.

#### Scenario: File too large
- **WHEN** the user attaches a 40 MB video
- **THEN** the file is not added, and the chat says it is larger than 25 MB

### Requirement: Attachments stay out of the game
The system SHALL keep attached files with the game but outside its code, its checkpoints and its release, and SHALL not let the coding agent change them.

#### Scenario: Release after attaching
- **WHEN** the user makes a release of a game whose conversation has attached files
- **THEN** none of the attached files are in the release folder

### Requirement: The agent receives the files
The system SHALL give the coding agent the location and original name of each attached file with the request, and SHALL tell it to open each file before changing the game.

#### Scenario: Screenshot of a bug
- **WHEN** the user sends "the owl clips through the tree" with a screenshot
- **THEN** the agent's request names the screenshot's location, and the agent can open the picture

### Requirement: Show attachments in the conversation
The system SHALL show the files of each sent message in the conversation: pictures as thumbnails that open full size, sounds with a player, other files by name.

#### Scenario: Look back at a message
- **WHEN** the user scrolls back to a message sent with a picture and a sound
- **THEN** the picture's thumbnail and a player for the sound are shown with the message text

### Requirement: Attachments are served only to the studio's page
The system SHALL serve attached files only through the studio's authenticated address and SHALL never present one as a web page.

#### Scenario: Attached HTML file
- **WHEN** the user attaches an HTML file and opens it from the conversation
- **THEN** the studio offers it as a download and does not run it
