# Who should write the games?

Task 1.3, run on 2026-12-17. We gave the same one-paragraph brief for a 2D fox platformer to two builders.

**Result:** the coding agent made the better game, so it stays our builder. Deepy's builder was faster.

![Deepy's game on top, the coding agent's below](images/builders.png)

| | Deepy Prime's app builder | Claude Code with the skills pack |
| --- | --- | --- |
| Time | 10.5 min | 14.5 min |
| Where it ran | Entirely on the DGX Spark | Anthropic's service, using the user's account |
| Cost | Electricity | Equal to US$3.26 of API use |
| Code | 502 lines of JavaScript on a plain canvas | 1,350 lines of TypeScript, 1.6 MB when built |
| Loading | 38 ms | 665 ms |
| Speed | 61 frames per second | 61 frames per second |
| Errors | One missing icon | None |
| Sound | None | Effects made in code |
| Touch controls | Yes | No |
| Tested its own game | No. The host had no browser for it | Yes, in Chrome |
| Look | Simple shapes | Clearly more finished |

Both were opened in headless Chrome and given the same key presses. This is one brief and one run each, judged by one agent, so treat the look as an opinion.

Deepy left its test keys (T, B, K and G) in the finished game, where players could use them to cheat. It also could not publish its app, because WanGP needs Playwright's Chromium for that and the Spark does not have it.

The source of both games is in `builders/`.
