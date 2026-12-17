import { render } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { get, type ProjectState, post, type StudioState } from "./api.ts";
import { Assets } from "./assets.tsx";
import { AttachButton, Chips, MessageFiles, pasted, useAttachments, useDrop } from "./attach.tsx";
import { Problem, time, useAction } from "./bits.tsx";
import { Home } from "./home.tsx";
import { Markdown } from "./markdown.tsx";
import { History, Release } from "./release.tsx";
import { HostStatus, Settings } from "./setup.tsx";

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

const TABS = ["Play", "Assets", "History", "Release"] as const;

function App() {
  const studio = usePolled<StudioState>("state", 3000);
  const [id, setId] = useState<string | null>(sessionStorage.getItem("project"));
  const [settings, setSettings] = useState(false);
  const open = (next: string | null) => {
    if (next) sessionStorage.setItem("project", next);
    else sessionStorage.removeItem("project");
    setId(next);
  };
  const { state } = studio;
  if (!state) return <main class="home">{studio.error ? <Problem text={studio.error} /> : <p>Opening…</p>}</main>;
  const { host } = state;
  return (
    <>
      <nav class="top">
        {id ? (
          <button type="button" class="quiet" onClick={() => open(null)}>
            ← All games
          </button>
        ) : (
          <strong>Game Studio</strong>
        )}
        <span class="space" />
        <button type="button" class="quiet" onClick={() => setSettings(true)} data-test="settings">
          <i class={`dot ${host?.health?.ready ? "on" : ""}`} />
          {host ? (host.health?.ready ? "WanGP ready" : host.health ? "WanGP not ready" : "Checking WanGP") : "No WanGP"}
        </button>
        <button type="button" class="quiet" onClick={() => setSettings(true)}>
          Settings and about
        </button>
      </nav>
      <Problem text={studio.error} />
      {id ? (
        <Project id={id} studio={state} leave={() => open(null)} connect={() => setSettings(true)} />
      ) : (
        <Home state={state} refresh={studio.refresh} open={open} />
      )}
      {settings && <Settings state={state} refresh={studio.refresh} close={() => setSettings(false)} />}
    </>
  );
}

function Project({ id, studio, leave, connect }: { id: string; studio: StudioState; leave: () => void; connect: () => void }) {
  const { state, error, refresh } = usePolled<ProjectState>(`projects/${id}`, 1000);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Play");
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
  const waiting = state.assets.filter((asset) => !asset.current && !asset.job).length;
  // Assets being made turn the count red, so it stands out while they arrive.
  const making = state.assets.filter((asset) => ["queued", "running"].includes(asset.job?.state ?? "")).length;
  const count = waiting || making;
  return (
    <div class="project">
      <Chat state={state} refresh={refresh} />
      <main>
        <div class="tabs" role="tablist" aria-label={state.info.name}>
          {TABS.map((name) => (
            <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>
              {name}
              {name === "Assets" && count > 0 && (
                <small class={making ? "making" : undefined} title={making ? `${making} being made` : undefined}>
                  {count}
                </small>
              )}
            </button>
          ))}
        </div>
        <Problem text={error} />
        {/* The game stays loaded while another tab is open. */}
        <div class="stage" hidden={tab !== "Play"}>
          <Preview state={state} shown={tab === "Play"} />
        </div>
        {tab !== "Play" && (
          <div class="scroll" role="tabpanel">
            {tab === "Assets" && (
              <>
                {studio.host && !studio.host.health?.ready && <HostStatus state={studio} />}
                <Assets
                  state={state}
                  hostReady={studio.host !== null}
                  askFirst={studio.limits.askBeforeMaking}
                  refresh={refresh}
                  connect={connect}
                />
              </>
            )}
            {tab === "History" && <History state={state} refresh={refresh} />}
            {tab === "Release" && <Release state={state} studio={studio} refresh={refresh} />}
          </div>
        )}
      </main>
    </div>
  );
}

function Preview({ state, shown }: { state: ProjectState; shown: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [again, setAgain] = useState(0);
  const { preview } = state;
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
        src={`${preview.url}?build=${preview.build}-${again}`}
        title={state.info.name}
        sandbox="allow-scripts allow-pointer-lock"
        allow="autoplay; gamepad; fullscreen"
      />
      <div class="under">
        <button type="button" class="quiet" onClick={() => setAgain(again + 1)}>
          Restart
        </button>
        <button type="button" class="quiet" onClick={() => frame.current?.requestFullscreen()}>
          Full screen
        </button>
        <span>Click the game before you use the keyboard.</span>
      </div>
    </>
  );
}

function Chat({ state, refresh }: { state: ProjectState; refresh: () => void }) {
  const { work, messages } = state;
  const { busy, error, run } = useAction();
  const [text, setText] = useState("");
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
        <p>{state.info.dimension === "3D" ? "3D, with three.js" : "2D, with Phaser"}</p>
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
              <span>{time(work.seconds)}</span>
              {work.kind === "request" && (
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
