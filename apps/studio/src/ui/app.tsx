import { render } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { get, openLink, type ProjectState, post, type StudioState } from "./api.ts";
import { Assets } from "./assets.tsx";
import { AttachButton, Chips, MessageFiles, pasted, useAttachments, useDrop } from "./attach.tsx";
import { Elapsed, Problem, useAction } from "./bits.tsx";
import { firstSection, SECTIONS, type Section } from "./checklist.tsx";
import { Guide } from "./guide.tsx";
import { Home } from "./home.tsx";
import { wangpFor } from "./makers.ts";
import { Markdown } from "./markdown.tsx";
import { ModPlay, ModPreview } from "./mod.tsx";
import { ModRelease } from "./mod-release.tsx";
import { History, Release } from "./release.tsx";
import { ElevenLabsStatus, HiggsfieldStatus, HostStatus, PlanStatus, Settings } from "./setup.tsx";
import { Speak, spoken } from "./speak.tsx";

/** Asks for the state again and again, and only passes it on when it changed. */
function usePolled<T>(path: string | null, every: number) {
  const [state, setState] = useState<T | null>(null);
  const [error, setError] = useState("");
  const last = useRef("");
  const refresh = useCallback(async () => {
    if (!path) return;
    try {
      const next = await get<T>(path);
      const text = JSON.stringify(next);
      setError("");
      if (text === last.current) return;
      last.current = text;
      setState(next);
    } catch (problem) {
      setError((problem as Error).message);
    }
  }, [path]);
  useEffect(() => {
    last.current = "";
    setState(null);
    void refresh();
    const timer = setInterval(refresh, every);
    return () => clearInterval(timer);
  }, [refresh, every]);
  return { state, error, refresh };
}

const TABS = ["Play", "Preview", "Assets", "History", "Release"] as const;
/** A web game is its own preview. A mod has pictures from its test. */
const GAME_TABS = TABS.filter((name) => name !== "Preview");
/** Set with `--label`, so a studio for development can't be mistaken for the one with the real games. */
const LABEL = document.body.dataset.label ?? "";
const Label = () => (LABEL ? <strong data-test="label">{LABEL}</strong> : null);

/** Which part of Settings is open, kept in the browser's history so that Back leaves it and a reload stays on it. */
function useSettings() {
  const now = () => {
    const open = (history.state as { settings?: string } | null)?.settings;
    return SECTIONS.find(([id]) => id === open)?.[0] ?? null;
  };
  const [section, setSection] = useState<Section | null>(now);
  useEffect(() => {
    const moved = () => setSection(now());
    addEventListener("popstate", moved);
    return () => removeEventListener("popstate", moved);
  }, []);
  const show = (next: Section | null) => {
    if (!next) return history.back();
    if (now()) history.replaceState({ settings: next }, "");
    else history.pushState({ settings: next }, "");
    setSection(next);
  };
  return [section, show] as const;
}

function App() {
  const studio = usePolled<StudioState>("state", 3000);
  const [id, setId] = useState<string | null>(sessionStorage.getItem("project"));
  const [settings, show] = useSettings();
  const open = (next: string | null) => {
    if (next) sessionStorage.setItem("project", next);
    else sessionStorage.removeItem("project");
    setId(next);
  };
  const { state } = studio;
  if (!state)
    return (
      <>
        {LABEL && (
          <nav class="top labelled">
            <Label />
          </nav>
        )}
        <main class="home">{studio.error ? <Locked error={studio.error} /> : <p>Opening…</p>}</main>
      </>
    );
  // The one that makes the pictures, which is what most games wait for.
  const maker =
    state.pictures === "higgsfield"
      ? { name: "Higgsfield", section: "higgsfield" as const, health: state.higgsfield?.health }
      : state.pictures === "higgsfield-plan"
        ? { name: "Higgsfield", section: "higgsfield" as const, health: state.higgsfieldPlan?.health }
        : { name: state.host ? "WanGP" : "", section: "wangp" as const, health: state.host?.health };
  return (
    <>
      <nav class={LABEL ? "top labelled" : "top"}>
        {settings ? (
          <button type="button" class="quiet" onClick={() => show(null)} data-test="leave-settings">
            {id ? "← Back to the game" : "← Back to your games"}
          </button>
        ) : id ? (
          <button type="button" class="quiet" onClick={() => open(null)}>
            ← All games
          </button>
        ) : (
          <strong>Game Studio</strong>
        )}
        <Label />
        <span class="space" />
        {!settings && (
          <>
            <button type="button" class="quiet" onClick={() => show(maker.section)} data-test="settings">
              <i class={`dot ${maker.health?.ready ? "on" : ""}`} />
              {maker.name
                ? maker.health?.ready
                  ? `${maker.name} ready`
                  : maker.health
                    ? `${maker.name} not ready`
                    : `Checking ${maker.name}`
                : "No WanGP"}
            </button>
            <button type="button" class="quiet" onClick={() => show(firstSection(state))}>
              Settings
            </button>
          </>
        )}
      </nav>
      <Problem text={studio.error} />
      {/* The game and the words being typed stay as they are behind Settings. */}
      <div class="view" hidden={settings !== null}>
        {id ? (
          <Project id={id} studio={state} leave={() => open(null)} connect={(section) => show(section ?? maker.section)} />
        ) : (
          <Home state={state} refresh={studio.refresh} open={open} />
        )}
      </div>
      {settings && <Settings state={state} refresh={studio.refresh} section={settings} show={show} />}
    </>
  );
}

/** The studio could not be opened. Without a key, the link can be pasted here, for when a browser or an app dropped the part after the #. */
function Locked({ error }: { error: string }) {
  const [link, setLink] = useState("");
  return (
    <>
      <Problem text={error} />
      {error.includes("own link") && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            openLink(link);
          }}
        >
          <label>
            Paste the whole link, with the part after the #
            <input
              type="text"
              name="link"
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              value={link}
              onInput={(event) => setLink(event.currentTarget.value)}
            />
          </label>
          <button type="submit" disabled={!link.trim()}>
            Open the studio
          </button>
        </form>
      )}
    </>
  );
}

function Project({
  id,
  studio,
  leave,
  connect,
}: {
  id: string;
  studio: StudioState;
  leave: () => void;
  connect: (section?: Section) => void;
}) {
  const { state, error, refresh } = usePolled<ProjectState>(`projects/${id}`, 1000);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Play");
  const [text, setText] = useState("");
  const [guide, setGuide] = useState(false);
  if (!state)
    return error ? (
      <main class="home">
        <Problem text={error} />
        <button type="button" onClick={leave}>
          Back to all games
        </button>
      </main>
    ) : (
      <main class="home">Opening…</main>
    );
  const waiting = state.assets.filter((asset) =>
    asset.use ? asset.trial?.state === "held" || (!asset.versions.length && !asset.job) : !asset.current && !asset.job,
  ).length;
  // Assets being made turn the count red, so it stands out while they arrive.
  const making = state.assets.filter((asset) => ["queued", "running"].includes(asset.job?.state ?? "")).length;
  const count = waiting || making;
  const wangp = wangpFor(studio, Boolean(state.mod));
  return (
    <div class="project">
      <Chat state={state} studio={studio} refresh={refresh} text={text} setText={setText} />
      <main>
        <div class="tabs" role="tablist" aria-label={state.info.name}>
          {(state.mod ? TABS : GAME_TABS).map((name) => (
            <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>
              {name}
              {name === "Assets" && count > 0 && (
                <small class={making ? "making" : undefined} title={making ? `${making} being made` : undefined}>
                  {count}
                </small>
              )}
            </button>
          ))}
          {state.mod && (
            <>
              <span class="space" />
              <button type="button" class="quiet" onClick={() => setGuide(true)} data-test="open-guide">
                Guide
              </button>
            </>
          )}
        </div>
        <Problem text={error} />
        {/* The game stays loaded while another tab is open. */}
        <div class={state.mod ? "stage wide" : "stage"} hidden={tab !== "Play"}>
          {state.mod ? (
            <ModPlay state={state} studio={studio} refresh={refresh} guide={() => setGuide(true)} />
          ) : (
            <Preview state={state} shown={tab === "Play"} />
          )}
        </div>
        {tab !== "Play" && (
          <div class="scroll" role="tabpanel">
            {tab === "Preview" && state.mod && <ModPreview state={state} />}
            {tab === "Assets" && (
              <>
                {studio.host && !studio.host.health?.ready && wangp.waits && (
                  <>
                    <HostStatus state={studio} />
                    {studio.host.health && wangp.others && (
                      <p class="soft" data-test="wangp-waits">
                        Only {wangp.waits} wait for WanGP. Other services make the {wangp.others}.
                      </p>
                    )}
                  </>
                )}
                {studio.pictures === "higgsfield" && !studio.higgsfield?.health?.ready && <HiggsfieldStatus state={studio} />}
                {studio.pictures === "higgsfield-plan" && !studio.higgsfieldPlan?.health?.ready && <PlanStatus state={studio} />}
                {!state.mod && (studio.sounds === "elevenlabs" || studio.music === "elevenlabs") && !studio.elevenlabs?.health?.ready && (
                  <ElevenLabsStatus state={studio} />
                )}
                <Assets
                  state={state}
                  makes={studio.makes}
                  paid={studio.paid}
                  price={(studio.pictures === "higgsfield-plan" ? studio.higgsfieldPlan : studio.higgsfield)?.health?.price?.usd}
                  askFirst={studio.limits.askBeforeMaking || studio.paid.length > 0}
                  refresh={refresh}
                  connect={() => connect()}
                />
              </>
            )}
            {tab === "History" && <History state={state} refresh={refresh} />}
            {tab === "Release" &&
              (state.mod ? (
                <ModRelease state={state} studio={studio} refresh={refresh} connect={() => connect("minecraft")} />
              ) : (
                <Release state={state} studio={studio} refresh={refresh} />
              ))}
          </div>
        )}
      </main>
      {guide && (
        <Guide
          inMod
          close={() => setGuide(false)}
          // What the user has written already stays.
          use={(example) => setText((now) => (now.trim() ? `${now.trimEnd()}\n${example}` : example))}
        />
      )}
    </div>
  );
}

function Preview({ state, shown }: { state: ProjectState; shown: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [again, setAgain] = useState(0);
  const [filling, setFilling] = useState(false);
  const { preview } = state;
  const address = () =>
    location.protocol === "https:"
      ? `https://${location.hostname}:${preview!.securePort}/`
      : preview!.url.replace("127.0.0.1", location.hostname);
  // iPhone browsers only let videos go full screen, so there the game fills the page instead.
  const fullScreen = async () => {
    try {
      await frame.current!.requestFullscreen();
    } catch {
      setFilling(true);
    }
    frame.current?.focus();
  };
  useEffect(() => {
    if (shown) frame.current?.focus();
  }, [shown, preview?.build]);
  if (!preview)
    return (
      <p class="blank">
        {state.work
          ? "The first version is being made. It takes a few minutes."
          : "There is no version to play yet. Ask for one in the chat."}
      </p>
    );
  return (
    <>
      <iframe
        key={`${preview.build}-${again}`}
        ref={frame}
        class={filling ? "filling" : undefined}
        src={`${address()}?build=${preview.build}-${again}`}
        title={state.info.name}
        sandbox="allow-scripts allow-pointer-lock"
        allow="autoplay; gamepad; fullscreen"
      />
      <div class="under">
        <button type="button" class="quiet" onClick={() => setAgain(again + 1)}>
          Restart
        </button>
        <button type="button" class="quiet" onClick={() => void fullScreen()}>
          Full screen
        </button>
        <span>Click the game before you use the keyboard.</span>
      </div>
      {filling && (
        <button type="button" class="leave" aria-label="Leave full screen" onClick={() => setFilling(false)}>
          ✕
        </button>
      )}
    </>
  );
}

interface ChatProps {
  state: ProjectState;
  studio: StudioState;
  refresh: () => void;
  text: string;
  setText: (next: string | ((before: string) => string)) => void;
}

function Chat({ state, studio, refresh, text, setText }: ChatProps) {
  const { work, messages } = state;
  const { busy, error, run } = useAction();
  const attachments = useAttachments(state.id);
  const drop = useDrop(attachments);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length, work?.log.length]);
  const send = (event: Event) => {
    event.preventDefault();
    if ((!text.trim() && !attachments.files.length) || work || attachments.waiting) return;
    void run(async () => {
      await post(`projects/${state.id}/ask`, { text, files: attachments.files });
      setText("");
      attachments.clear();
      refresh();
    });
  };
  return (
    <aside class={drop.dragging ? "chat dragging" : "chat"} {...drop.handlers}>
      {drop.dragging && (
        <div class="drop" aria-hidden="true">
          Drop files to attach them
        </div>
      )}
      <header>
        <h1>{state.info.name}</h1>
        {state.info.kind === "minecraft" ? (
          <p>Mod for Minecraft {state.info.minecraft.version}, with Fabric</p>
        ) : (
          <p>{state.info.dimension === "3D" ? "3D, with three.js" : "2D, with Phaser"}</p>
        )}
      </header>
      <div class="messages" ref={list} aria-live="polite">
        {messages.map((message) => (
          <div key={message.at + message.text.length} class={`message ${message.from}`}>
            {message.text && (message.from === "user" ? <p>{message.text}</p> : <Markdown text={message.text} />)}
            {message.files?.length ? <MessageFiles project={state.id} files={message.files} /> : null}
          </div>
        ))}
        {work && (
          <div class="work" data-test="work">
            <div class="row">
              <strong>{work.stage}</strong>
              <Elapsed seconds={work.seconds} />
              {(work.kind === "request" || work.kind === "page" || work.kind === "pictures") && (
                <button
                  type="button"
                  onClick={() =>
                    run(async () => {
                      await post(`projects/${state.id}/stop`);
                      refresh();
                    })
                  }
                >
                  Stop
                </button>
              )}
            </div>
            {work.log.length > 0 && (
              <ul>
                {work.log.slice(-6).map((line, at) => (
                  <li key={`${at}-${line}`}>{line.length > 220 ? `${line.slice(0, 220)}…` : line}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <form onSubmit={send}>
        <Problem text={error} />
        <textarea
          rows={3}
          value={text}
          aria-label="What to change"
          placeholder={work ? "You can write the next change while this one is made." : "What should change?"}
          onInput={(event) => setText(event.currentTarget.value)}
          onPaste={(event) => pasted(event, attachments)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.isComposing) send(event);
          }}
        />
        <Chips attachments={attachments} />
        <div class="row send">
          <AttachButton attachments={attachments} />
          <Speak state={studio} add={(words) => setText(spoken(words))} />
          <button
            type="submit"
            class="main"
            disabled={busy || work !== null || attachments.waiting || (!text.trim() && !attachments.files.length)}
          >
            Send
          </button>
        </div>
      </form>
    </aside>
  );
}

render(<App />, document.getElementById("app")!);
