import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { type ProjectState, post, type StudioState, sayLast, secureLink } from "./api.ts";
import { Problem, useAction } from "./bits.tsx";
import { PlaySetup } from "./mod.tsx";

type Props = { state: ProjectState; studio: StudioState; refresh: () => void };

/** This tab, for the studio. The screen goes to one tab at a time, so the others must not ask for it. */
const TAB = Math.random().toString(36).slice(2);
/** A tab that was just opened or loaded again takes a game that no tab shows. The old page may still be letting go of it. */
const FIRST_SECONDS = 3;

/** The keyboard as browsers that can hold it offer it. TypeScript doesn't know it yet. */
const keyboard = () => (navigator as { keyboard?: { lock?: () => Promise<void>; unlock?: () => void } }).keyboard;

/** The element of the screen's own page that takes the mouse. */
const SURFACE = "overlayInput";

/**
 * The screen's own page sizes the picture once, in pixels, and a game with a fixed size never gets another.
 * So here the picture, and what takes the mouse, follow the room there is, in the shape of the game.
 */
const FILL = `.video-container > video, .video-container > canvas, .video-container > #${SURFACE} {
  inset: 0 !important;
  margin: auto !important;
  width: min(100vw, 100vh * 16 / 9) !important;
  height: min(100vh, 100vw * 9 / 16) !important;
}`;

/**
 * The game's picture. The mouse belongs to the game only after a click: without that a browser sends places and not movement,
 * and the view drops to the ground. So until then a cover lies over the picture and nothing reaches the game.
 */
function Screen({ path, name, busy, children }: { path: string; name: string; busy: string; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [held, setHeld] = useState(false);
  const [problem, setProblem] = useState("");

  const watch = () => {
    const page = frame.current?.contentDocument;
    if (!page) return;
    const style = page.createElement("style");
    style.textContent = FILL;
    page.head.append(style);
    page.addEventListener("pointerlockchange", () => {
      const now = page.pointerLockElement !== null;
      setHeld(now);
      if (now) return;
      // From here on keys are for the studio again.
      frame.current?.blur();
      window.focus();
    });
  };

  const hold = async () => {
    setProblem("");
    const view = frame.current?.contentWindow;
    const surface = frame.current?.contentDocument?.getElementById(SURFACE);
    if (!view || !surface) return setProblem("The picture is still loading. Click again in a moment.");
    if (!surface.requestPointerLock) return setProblem("This browser can't give the mouse to the game. Use a browser on a computer.");
    frame.current!.focus();
    view.focus();
    surface.focus();
    // Right after Escape a browser refuses for about a second.
    for (let tries = 0; ; tries++) {
      try {
        await surface.requestPointerLock();
        return;
      } catch {
        if (tries === 5) return setProblem("The browser didn't give the mouse to the game. Click again.");
        await new Promise((done) => setTimeout(done, 300));
      }
    }
  };

  const fullScreen = async () => {
    // The mouse first: going full screen uses the click up, and without one a browser doesn't give the mouse.
    const mouse = hold();
    try {
      await box.current!.requestFullscreen();
      // With the keyboard held, a short Escape goes to the game. Where a browser can't do that, Escape also leaves the full screen.
      await keyboard()
        ?.lock?.()
        .catch(() => {});
      await mouse;
    } catch {
      await mouse;
      setProblem("This browser can't show the game on the full screen.");
    }
  };

  useEffect(() => {
    if (!held) return;
    // Outside full screen, Control+W runs forward on a Mac and closes the tab elsewhere. Then the browser asks first.
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [held]);

  return (
    <>
      <div class="live" ref={box} data-test="live">
        <iframe
          ref={frame}
          src={path}
          title={`${name} in Minecraft`}
          sandbox="allow-scripts allow-same-origin allow-pointer-lock"
          allow="autoplay; fullscreen"
          onLoad={watch}
        />
        {busy ? (
          <p class="cover" role="status">
            <span>
              <span class="spinner" aria-hidden="true" />
              {busy}
            </span>
          </p>
        ) : (
          !held && (
            <button type="button" class="cover" onClick={() => void hold()} data-test="live-hold">
              Click to play
            </button>
          )
        )}
      </div>
      <div class="row">
        <button type="button" onClick={() => void fullScreen()} disabled={Boolean(busy)}>
          Full screen
        </button>
        {children}
      </div>
      <p class="soft">Escape pauses the game and gives the mouse back. In full screen, hold Escape to leave.</p>
      <Problem text={problem} />
    </>
  );
}

/** Deletes the world, so it asks first. */
function FreshWorld({ start, busy }: { start: () => void; busy: boolean }) {
  const [asked, setAsked] = useState(false);
  if (!asked)
    return (
      <button type="button" disabled={busy} onClick={() => setAsked(true)}>
        Fresh world
      </button>
    );
  return (
    <div class="note warn" data-test="fresh-world">
      <p>This deletes this mod's test world, with everything built in it. It can't be undone.</p>
      <div class="row">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setAsked(false);
            start();
          }}
        >
          Delete it and start a new world
        </button>
        <button type="button" onClick={() => setAsked(false)}>
          Keep my world
        </button>
      </div>
    </div>
  );
}

/** Plays the tested mod in the real game, here on the page. */
export function LivePlay({ state, studio, refresh }: Props) {
  const { busy, error, run } = useAction();
  const { minecraft } = studio;
  const live = state.mod!.live;
  const mine = live?.project === state.id ? live : null;
  const phase = mine?.phase ?? "stopped";
  // The picture stays while a new version replaces the old one, so the player only waits.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (phase === "playing") setSeen(true);
    else if (phase !== "restarting") setSeen(false);
  }, [phase]);

  const act = (path: string, body: object = {}) =>
    void run(async () => {
      await post(`projects/${state.id}/play${path}`, { ...body, tab: TAB });
      refresh();
    });
  const tell = () =>
    void run(async () => {
      const text = `I played the mod in the Play tab. ${mine!.why} This is what the game says about it:\n\n${mine!.reason}\n\nFind the cause and fix it. Add a test that fails without the fix.`;
      await post(`projects/${state.id}/ask`, { text });
      refresh();
    });

  const on = ["starting", "playing", "restarting"].includes(phase);
  const here = mine?.tab === TAB;
  const free = on && isSecureContext && !mine?.tab;
  const opened = useRef(Date.now());
  useEffect(() => {
    if (free && Date.now() - opened.current < FIRST_SECONDS * 1000) act("/show");
  }, [free]);
  useEffect(() => {
    const leave = () => sayLast(`projects/${state.id}/play/leave`, { tab: TAB });
    addEventListener("pagehide", leave);
    return () => {
      removeEventListener("pagehide", leave);
      leave();
    };
  }, [state.id]);

  if (!minecraft.supported) return null;
  if (!minecraft.playable)
    return (
      <section class="stack" data-test="live-play">
        <PlaySetup state={studio} refresh={refresh} />
      </section>
    );

  const other = live && !mine && ["starting", "playing", "restarting"].includes(live.phase) ? live.project : null;
  const otherName = other && (studio.projects.find((one) => one.id === other)?.name ?? "Another mod");
  const elsewhere = isSecureContext && phase === "playing" && !here;
  const shown = isSecureContext && here && (phase === "playing" || (phase === "restarting" && seen));
  const buttons = (
    <>
      {!on && phase !== "stopping" && (
        <button type="button" class="main" disabled={busy || !isSecureContext} onClick={() => act("")}>
          {phase === "failed" ? "Start again" : "Play"}
        </button>
      )}
      {phase === "failed" && mine!.reason && (
        <button type="button" disabled={busy || state.work !== null} onClick={tell}>
          Ask the agent to fix it
        </button>
      )}
      {elsewhere && (
        <button type="button" class="main" disabled={busy} onClick={() => act("/show")}>
          Play here
        </button>
      )}
      {on && (
        <button type="button" disabled={busy} onClick={() => act("/stop")}>
          Stop
        </button>
      )}
      {isSecureContext && phase !== "stopping" && <FreshWorld busy={busy} start={() => act("", { fresh: true })} />}
    </>
  );
  return (
    <section class="stack" data-test="live-play">
      <h2>Play it here</h2>
      {!isSecureContext && (
        <p class="note warn" data-test="live-secure">
          {studio.secure ? (
            <>
              Browsers only give the mouse to a game on a secure page.{" "}
              <a href={secureLink(studio.secure)}>Open the studio's secure address</a> to play here.
            </>
          ) : (
            "Browsers only give the mouse to a game on a secure page, and this studio has no secure address yet. Restart the studio to get one from Tailscale. If this message stays, the studio's log says why. You can also open the studio on its own computer, or download the mod."
          )}
        </p>
      )}
      {shown && (
        <Screen path={mine!.path} name={state.info.name} busy={phase === "restarting" ? "Restarting Minecraft with the new version…" : ""}>
          {buttons}
        </Screen>
      )}
      {(phase === "starting" || (phase === "restarting" && !seen)) && (
        <p class="note" role="status" data-test="live-starting">
          <span class="spinner" aria-hidden="true" />
          Starting Minecraft {mine!.version && `with ${mine!.version}`}. This takes about 15 seconds.
        </p>
      )}
      {elsewhere && (
        <p class="note" role="status" data-test="live-elsewhere">
          {mine!.tab
            ? "This game is open in another tab. Play here moves it to this one, and nothing you built is lost."
            : "The game is running, and no tab shows it."}
        </p>
      )}
      {phase === "stopping" && (
        <p class="note" role="status">
          <span class="spinner" aria-hidden="true" />
          Saving the world…
        </p>
      )}
      {phase === "stopped" && mine?.why && <p class="note">{mine.why}</p>}
      {phase === "failed" && (
        <div class="note warn" role="alert" data-test="live-failed">
          <p>{mine!.why}</p>
          {mine!.reason && <pre class="reason">{mine!.reason}</pre>}
        </div>
      )}
      {on && mine?.kept && (
        <p class="note">
          This version has fewer items or blocks than the last one you played, and Minecraft drops what it doesn't know. So your world was
          copied first. The copy is in the game's list of worlds, as “{mine.kept}”.
        </p>
      )}
      {otherName && <p class="note">{otherName} is being played now. Starting this mod saves and stops that one.</p>}
      {!shown && <div class="row">{buttons}</div>}
      <Problem text={error} />
      {!on && phase !== "failed" && (
        <p class="soft">
          The real game, on the studio's computer, in a flat Creative world that stays between changes. A change that passes its tests
          restarts the game by itself.
        </p>
      )}
    </section>
  );
}
