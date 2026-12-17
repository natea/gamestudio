# Tasks

## 1. Storing and sending files

- [x] 1.1 Add `attach`, `attachment` and `attachments` to `OpenProject`: store under `.studio/attachments/<random>-<clean name>`, enforce 25 MB, non-empty and 10 per message (a started version is saved as `chat-attachments-start.patch` in the session scratchpad)
- [x] 1.2 Server: `POST projects/<id>/attach` (raw bytes), `GET projects/<id>/attachment/<id>` (octet-stream, pattern-checked), and `ask` taking `files`, checked before the change starts
- [x] 1.3 Keep `files` on the user's message in the conversation, and allow a message with files and no text
- [x] 1.4 Add the file list and how to use it to the request sent to the agent
- [x] 1.5 Add an "Attached files" section to `templates/common/CLAUDE.md`, refreshed in existing games when they open

## 2. Chat page

- [x] 2.1 Paste: take files from the clipboard in the chat box, keeping plain text paste as it is
- [x] 2.2 Drop: accept files dropped anywhere on the chat panel, with a visible drop area while dragging
- [x] 2.3 An "Attach" button with a file picker that takes several files
- [x] 2.4 Chips under the box with a thumbnail or file name, upload progress or error, and a remove button
- [x] 2.5 Show each message's files: picture thumbnails that open full size, sound players, other files as named downloads
- [x] 2.6 Keyboard and screen reader labels for the chips and the Attach button

## 3. Asset redo requests

- [x] 3.1 Read and check `assets/redo.json` after a passing run: known asset, not already being made, references only from this game's attached pictures; then delete the file
- [x] 3.2 Pass reference pictures as `media` on the render request, named in the prompt next to any style reference
- [x] 3.3 With "Ask before making art and sound" off, start the job; with it on, show the proposed note on the Assets tab with a button to make it
- [x] 3.4 Report dropped requests in the conversation with the reason
- [x] 3.5 Document `assets/redo.json` in `templates/common/CLAUDE.md`
- [x] 3.6 Make again form: take a reference picture by paste, drop or picker

## 4. Tests and docs

- [x] 4.1 Unit tests: size and count limits, name cleaning, id pattern on download, missing file refused before the change starts
- [x] 4.2 Unit tests for redo requests: unknown id, asset being made, foreign reference, description change, both settings
- [x] 4.3 Browser test: paste a picture, drop a sound, send with text, see both in the message, and see their paths in the agent's prompt
- [x] 4.4 Browser test: a scripted agent writes a redo request for the hero sprite, and a new version with the reference arrives and passes its test
- [x] 4.5 Check that a release has no attached files
- [x] 4.6 docs/make-a-game.md: attaching screenshots and references, and asking for a new version of an asset in the chat
- [x] 4.7 Run the whole test suite and `openspec validate add-chat-attachments --strict`
