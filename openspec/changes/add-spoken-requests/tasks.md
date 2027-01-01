# Tasks

A first version of groups 1 to 4 was written before this plan. Each box is ticked only after the code has been checked against the specs and its verification has been run.

## 1. Speech service

- [ ] 1.1 Add `deploy/game-studio-speech.service` and `scripts/install-speech.sh` with a pinned commit and checksum; verify the service answers `/health` on 127.0.0.1 only, and that a second run downloads and builds nothing
- [ ] 1.2 Keep `GAMESTUDIO_SPEECH` when `scripts/install-service.sh` writes the environment again; verify by reading the file it writes
- [ ] 1.3 Document installing, removing and the public certificate log in `docs/run-as-a-service.md`; verify its commands match the scripts

## 2. Turning a recording into text

- [ ] 2.1 Add the speech client and the `speech` route; verify tests cover a good recording, a missing key, a wrong format, over 5 minutes, silence, no words, and a service that is down
- [ ] 2.2 Without a configured service, offer nothing; verify with a test of the state and the route

## 3. Secure address

- [ ] 3.1 Answer HTTPS in the shared listener for the studio and previews; verify tests cover the host and origin checks, the frame policy, and the plain address still working
- [ ] 3.2 Get the certificate from Tailscale, accept it late, and swap a renewed one on the same port; verify the swap with a test, and the real certificate on the Spark
- [ ] 3.3 Open previews at their secure port from a secure page; verify in a browser that a game plays past its loading screen over HTTPS

## 4. Speak button

- [ ] 4.1 Add Speak to the chat and the new game form, adding to the box without sending; verify with browser tests of both places
- [ ] 4.2 Let the microphone go after recording and when the user leaves; verify both with browser tests
- [ ] 4.3 Stop by itself after 5 minutes; verify with a browser test that moves the clock
- [ ] 4.4 On a page without a microphone, link to the secure address with the key; verify with a browser test
- [ ] 4.5 Describe speaking in `docs/make-a-game.md`; verify the button names match the page

## 5. Whole system

- [ ] 5.1 Run every test suite, the type check, the linter and `openspec validate add-spoken-requests --strict`; verify all pass
- [ ] 5.2 Speak a request in a browser into a trial studio on the Spark; verify the words are right

## Workflow follow-up

- After the user approves: commit, open a pull request, merge and deploy.
- Then speak with a real voice from another computer and from a phone, including Safari.
