# Tasks

## 1. Find out what the docs don't say

Uses a little of the user's Google quota. Installing `agy` on the Spark and signing in there need the user.

- [ ] 1.1 On the Mac, in a throwaway game folder, record the events of a normal run, a continued run, a refused command, an edit of a protected file, and an unknown model. Remove account details from the recordings
- [ ] 1.2 On the Mac, check `--settings` with permission rules: whether the user's own allow rules still count, whether `ls && git status` is refused, whether relative and absolute write rules hold, and whether web search can be refused. Write the answers in design.md
- [ ] 1.3 On the Spark, after the user installs `agy` and runs `agy login --no-browser`, check that `agy login --status` and a small `-p` run work with the service's own environment
- [ ] 1.4 Check whether the Spark's sign-in survives a restart. Ask the user before restarting, or wait for the next one
- [ ] 1.5 Decide with the user if 1.2 or 1.3 fails: Mac only, or stop

## 2. The runner

- [ ] 2.1 Add Antigravity CLI to the agent list, after OpenCode: name, `agy`, install link, sign-in help for a computer and for a server, its variables, the tested version, and how its model names look
- [ ] 2.2 Write `antigravity.ts`: the arguments, the prompt on stdin, the settings file for each run, `agy login --status`, and no automatic update
- [ ] 2.3 Read its events: the conversation id, text, tool steps shown once, and the result with its error
- [ ] 2.4 Add `Path` and `CommandLine` to the shared tool mapping, with a test
- [ ] 2.5 Add it to the shared agent tests with the recordings from 1.1: normal, continued, refused, protected file, error, signed out, and only its own variables passed on
- [ ] 2.6 Test that a run never uses `--dangerously-skip-permissions` or `auto` mode, always uses `--no-server`, and leaves the user's Antigravity settings file unchanged
- [ ] 2.7 List its models from `agy models`, so Settings offers them in the same menu as Claude Code's and Codex's (needs the model menu, branch `natea/model-dropdown`)

## 3. The studio

- [ ] 3.1 Name it on the first-run screen, and test that a new install picks it only when Claude Code, Codex and OpenCode aren't ready
- [ ] 3.2 Change Gemini CLI's sign-in help to say who can use it, and test that an install that uses Gemini CLI keeps it
- [ ] 3.3 Check what the version before this one does with `antigravity` as the saved agent, and note it in design.md
- [ ] 3.4 Browser test: choose Antigravity CLI in Settings, make a change with the scripted agent, and see the switch note and an unchanged History

## 4. Try it for real

- [ ] 4.1 Run the live test with `STUDIO_LIVE_AGENT=antigravity` on the Mac, and on the Spark if 1.3 passed
- [ ] 4.2 With the user's yes, build one small game and make one change to it. Write down the model, the time, the repairs and the quota used in design.md

## 5. Docs

- [ ] 5.1 install.md: the new row, signing in on a server, which Google accounts work with which program, and that one account must not be shared
- [ ] 5.2 README, make-a-game.md, the site's agent list and the live test's list of names
- [ ] 5.3 Run the whole test suite, typecheck, lint and `openspec validate add-antigravity-agent --strict`
