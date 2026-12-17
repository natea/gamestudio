# Design

## Context

- The chat (`Chat` in `apps/studio/src/ui/app.tsx`) is a textarea that posts `{ text }` to `projects/<id>/ask`. The route starts the change in the background, so errors thrown inside `ask` reach only the terminal.
- Files already flow in one place: "Use my own file" uploads raw bytes to `projects/<id>/upload`. Pictures are shown by fetching them with the token header and making blob URLs (`fileUrl`), because `<img>` can't send the header. The studio page's CSP already allows `blob:` for images and media.
- `.studio/` is git-ignored in every game, so checkpoints never include it, and `exportRelease` copies only `dist`.
- The coding agent may read any file in the project, but Claude Code's flags deny edits to `.studio/**`.
- Render jobs already carry pictures. The style reference is sent as `media` on the request, and the job is told to use Qwen Edit with that picture as its input (`packages/core/src/prompts.ts`).
- The agent's only way to touch assets is `assets/plan.json`. `importPlan` adds new ids and drops unused ones, but it ignores changes to an asset that already exists.

## Goals / Non-Goals

**Goals:**
- Any file can reach the coding agent as a path, so this works for every agent in `add-agent-choice`.
- The agent can turn asset feedback into a new version without editing the files the studio owns.

**Non-Goals:**
- Letting the agent put an attached file into the game as an asset. That stays "Use my own file", which records the file's license.
- Sending sounds or 3D models as references to WanGP. Only pictures are references in this change.
- Pasting into the home page's "What game do you want to make?" box. It can come later the same way.

## Decisions

### 1. Upload when attached, send ids with the message

Each file is uploaded as soon as it is pasted, dropped or picked: raw bytes to `projects/<id>/attach?name=…`. The answer is `{ id, name }`. The chip shows a local blob URL, so it appears at once. Send posts `{ text, files: [{ id, name }] }`. Size errors appear on the chip right away instead of at send time. The `ask` route checks the files before starting the change, so a missing file is reported on the page.

- *Alternative: one multipart request with text and files.* It is simpler on the wire, but the user only learns about a bad file after pressing Send, and a large file blocks the message.

### 2. Stored in `.studio/attachments/<id>`

The id is 12 random characters plus a cleaned file name (`a1b2c3d4e5f6-owl-bug.png`). The name is kept so the agent and the user see what the file is, and the random part makes it impossible to guess. The download route accepts only ids that match that pattern and exist. It always answers `application/octet-stream`, as the asset file route does, so nothing is shown as a page. Files stay until the game is deleted. Cleanup can come later, because a conversation should keep showing what was sent.

### 3. The request names the files; the instructions say how to use them

The text sent to the agent is the user's message plus a short block listing each file's path and original name. The block tells the agent to open each file before changing anything, and that the files are feedback, not game assets. The template's `CLAUDE.md` gets a matching section. Claude Code reads pictures with its Read tool. Other agents read them as files.

### 4. Redo requests in `assets/redo.json`

The agent writes a list: `[{ "id": "fox", "note": "deeper orange", "description": "…", "references": [".studio/attachments/a1b2…-shot.png"] }]`. After a run passes its playtest, the studio reads it, then deletes it:

- unknown ids, assets already being made, and references that aren't this game's attached pictures are dropped, with a line in the conversation saying why;
- a new description replaces the asset's description;
- with "Ask before making art and sound" off, the job starts at once with the note and references;
- with it on, the asset is marked with the proposed note, and the Assets tab offers to make it.

References travel as `media` on the render request, like the style reference. The prompt names them "reference" and says what to take from them. When a style reference is also set, both are sent and the prompt names each one.

- *Alternative: let the agent edit `assets/manifest.json`.* The manifest records licenses and versions, and the studio must stay its only writer.
- *Alternative: let the agent call the studio's API.* That would need a token in the agent's environment, which the bootstrap design rules out.

### 5. Make again takes a reference too

The inline Make again form gets the same paste, drop and picker handling. A picture attached there is stored the same way and sent as a reference with the note.

## Risks / Trade-offs

- [Large files fill the disk over time] → 25 MB per file and 10 per message. The size of a game's attachments is shown in Settings later if it becomes a problem.
- [A pasted screenshot may hold private information, such as other windows] → Files never leave the computer except as part of the agent's request, which already reads the project. The chip shows the thumbnail before sending, so the user sees what goes.
- [An agent may ignore the attached files] → The request lists them right after the user's text, and the instructions say to open each one. The browser test checks that the paths reach the agent.
- [Qwen Edit may copy the reference too closely] → The prompt says what to take from each reference, and every version can be compared, kept or rolled back as today.

## Migration Plan

No migration. Older conversations have no `files` on their messages and show as before. Games get the `CLAUDE.md` section the next time they are opened, the same way the skills are refreshed.
