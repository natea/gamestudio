# Proposal

## Why

Feedback on a game is often visual: a screenshot of a bug, a picture of the look you want, a sound that's close but not right. The chat only takes text today, so the user has to describe what they see. And when the feedback is about an asset, the coding agent can't act on it: it can add assets to the plan, but it can't change one that already exists or ask for a new version.

## What Changes

- The chat box takes files three ways: paste (such as a screenshot from the clipboard), drag and drop onto the chat, and an **Attach** button that opens a file picker. Any kind of file works: pictures, sounds, models, text.
- Attached files show as chips under the message box before sending, with a thumbnail for pictures and a remove button. After sending, they show in the user's message, where pictures can be opened full size and sounds played.
- Each file is kept with the game but outside its code and release (`.studio/attachments`), with limits on size and count. The coding agent gets each file's path with the request and is told to open each one before changing anything.
- A message can be only files, with no text.
- The coding agent can ask for a new version of an existing asset. It names the asset, a note on what to change, a new description if needed, and attached pictures to use as references. The studio checks the request and makes the new version under the "Ask before making art and sound" setting (automatically, or waiting for approval). The new version enters the game only after it passes the playtest, as today.
- The asset's **Make again** form on the Assets tab takes a reference picture the same way, by paste, drop or file picker.

## Capabilities

### New Capabilities
- `request-attachments`: attaching files to a chat message, where they are kept, how they are shown, and how the coding agent receives them.
- `asset-redo-requests`: the coding agent asking for a new version of an existing asset, with a note and reference pictures, and the studio checking and carrying it out.

### Modified Capabilities
None. The related requirements (asset generation, game building) are still in the unarchived `bootstrap-game-studio` change, so `openspec/specs/` has nothing to modify yet.

## Impact

- `apps/studio/src/ui/app.tsx` and `app.css`: paste, drop and file picker on the chat; attachment chips; files in messages.
- `apps/studio/src/ui/assets.tsx`: a reference picture on Make again.
- `apps/studio/src/server.ts`: upload and download routes for attachments; `ask` takes a list of attached files.
- `apps/studio/src/project.ts`: storing attachments, adding them to the request, reading the agent's redo requests after a run.
- `packages/core`: a redo request file next to `assets/plan.json`, its checks, and passing a reference picture to a render job (the style reference already does this for pictures).
- `templates/common/CLAUDE.md`: tell the agent about attached files and how to ask for a new asset version.
- No new dependencies. Works with any coding agent, because files are passed as paths in the request (see `add-agent-choice`).
