# Design

## Context

See proposal.md for why. All of this is in the studio's own page (`apps/studio/src/ui`, Preact). The server already serves each version's file on request and already sends `work.seconds` with every state answer, so nothing changes there. The Assets tab renders every asset and every version in one scrolling list, and the page is laid out with several scrolling boxes, not the window.

## Goals / Non-Goals

**Goals:**
- Opening the Assets tab costs the same for 5 assets as for 500.
- No preview is still loading when the user scrolls to it at a normal pace.
- No server, API or stored-data change.

**Non-Goals:**
- Taking rows that are off the screen out of the page (a windowed list). The rows are cheap; the fetches and the 3D canvases are what cost.
- Freeing a preview once it is scrolled away.
- Sorting the list. The order still puts what needs the user first (see `inOrder` in `assets.tsx`); the filter keeps that order within a type.
- Remembering the chosen type between visits or in the address.

## Decisions

**Check positions on scroll, resize and a one-second timer, not with `IntersectionObserver`.** The versions of one asset scroll sideways inside their own box, inside a list that scrolls down. An observer is tied to one root, and its margin does not reach through nested scrolling boxes, so a version hidden to the right would not be seen coming. One capturing `scroll` listener on the window hears every scrolling box. The timer covers layout that moves without a scroll (a form opening, a job finishing). All waiting previews share one listener set, which is removed when none are waiting. Alternative considered: the browser's `loading="lazy"`. It only applies to `<img>` with a real address, and previews here are fetched with the link key and turned into object URLs, and include sounds and 3D models.

**Load two screens ahead below and to the right, one screen behind.** Enough that a preview is ready at scrolling speed, small enough that a long list still opens fast. The number is one constant.

**Near once, loaded for good.** Dropping and re-fetching previews as the user scrolls back and forth would cost more requests than it saves memory, and would tear down 3D canvases the user may have turned.

**A fixed light checker, not a theme color.** Game art is mostly drawn for a dark game, so a background that follows the dark theme is the case that fails. A light checker with low contrast between its squares shows dark art and transparency, and still shows the edge of white art. The 3D preview gets a light grey scene background, a little darker than the checker so that a white model still stands out. Alternative considered: a switch between light and dark per preview. More to learn for a problem the fixed choice already solves for most art.

**Filter with a row of toggle buttons, not a menu or tabs.** At most seven types exist, so all fit in one row, each showing its count, and one press changes the list. The row is a labelled group of buttons with `aria-pressed`. A type the game no longer has falls back to "All", so the list is never empty because of a stale choice.

**The Make button follows the filter.** Otherwise "Make 12 assets" would start jobs for assets the user can't see, some of which cost money. The summary line above still describes the whole game.

**The page counts time itself, from the last figure the studio sent.** The component keeps the last `seconds` it was given and when it got it, and shows `seconds` plus the time since. A new figure, even a lower one, replaces the old. Fifteen seconds without a new figure is several missed refreshes, long enough not to flicker on one slow answer.

## Risks / Trade-offs

- [A position check runs for every waiting preview on each scroll event] → Each check is one `getBoundingClientRect`. Previews leave the set once near, and the test covers 40 assets. If lists reach thousands of versions, throttle to one check per frame.
- [Very light or white art is now the hard case] → The checker's two tones keep its edge visible, and most game art is the dark case this fixes.
- [The studio reporting the same number of seconds twice looks like silence] → Seconds rise while work runs, so equal figures in a row mean under a second apart; the notice needs 15 seconds of them.
- [Filtering hides assets that need attention] → The summary line still counts them across the whole game.
