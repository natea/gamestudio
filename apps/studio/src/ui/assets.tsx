import { useEffect, useRef, useState } from "preact/hooks";
import { type AssetState, fileUrl, type ProjectState, post, upload } from "./api.ts";
import { AttachButton, Chips, pasted, useAttachments, useDrop } from "./attach.tsx";
import { Problem, time, useAction } from "./bits.tsx";
import { showModel } from "./model.ts";

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  ogg: "audio/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  glb: "model/gltf-binary",
};
const KIND: Record<string, string> = {
  image: "Picture",
  sprite: "Sprite",
  texture: "Texture",
  model: "3D model",
  music: "Music",
  sfx: "Sound effect",
  voice: "Voice",
};
const PLURAL: Record<string, string> = {
  image: "Pictures",
  sprite: "Sprites",
  texture: "Textures",
  model: "3D models",
  music: "Music",
  sfx: "Sound effects",
  voice: "Voices",
};
const SOUND = ["music", "sfx", "voice"];
const ACTIVE = ["queued", "running", "disconnected"];

/** Where an asset stands, in the order the list shows it: what still needs the user or the graphics card comes first. */
const GROUPS = [
  { id: "making", title: "Being made now" },
  { id: "todo", title: "Not in the game yet" },
  { id: "attention", title: "Needs your attention" },
  { id: "done", title: "In the game" },
] as const;
type Group = (typeof GROUPS)[number]["id"];
function groupOf(asset: AssetState): Group {
  if (ACTIVE.includes(asset.job?.state ?? "") || asset.trial?.state === "waiting") return "making";
  if (asset.trial) return "attention";
  if (asset.proposal) return "todo";
  if (asset.current) return "done";
  return asset.problem || asset.needs.length ? "attention" : "todo";
}
/** The words on an asset's own label. An asset that was made but is not used says so, since the game still shows its placeholder. */
function standing(asset: AssetState): { text: string; tone: "done" | "todo" } {
  if (asset.use) {
    const { trial, current } = asset;
    if (trial?.state === "waiting") return { text: trial.testing ? "Being tested in the game" : "Waiting for its test", tone: "todo" };
    if (trial?.state === "held") return { text: "Needs your choice", tone: "todo" };
    if (current) return { text: asset.proposal ? "In the mod, new version proposed" : "In the mod", tone: "done" };
    return { text: asset.versions.length ? "Made, not used yet" : "Stand-in", tone: "todo" };
  }
  if (asset.current) return { text: asset.proposal ? "In the game, new version proposed" : "In the game", tone: "done" };
  return { text: asset.versions.length ? "Made, not used yet" : "Not made yet", tone: "todo" };
}
const STATE: Record<string, string> = {
  queued: "Queued",
  running: "Being made",
  disconnected: "Disconnected",
  ready: "Ready",
  failed: "Failed",
  rejected: "Rejected",
  quarantined: "Held back",
  cancelled: "Cancelled",
};

const pixels = (size: number) => `${size}×${size}`;

/** Text with its web addresses made into links that open in a new tab. A closing full stop stays text. */
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s]*[^\s.,;:!?)])/).map((part, index) =>
        index % 2 ? (
          <a key={part} href={part} target="_blank" rel="noopener noreferrer">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** How far ahead of the screen a preview starts to load, in screen heights, so it is ready by the time it is scrolled to. */
const AHEAD = 2;
const waiting = new Set<() => void>();
const look = () => {
  for (const check of [...waiting]) check();
};
let timer: ReturnType<typeof setInterval> | undefined;
function watch(check: () => void) {
  if (!waiting.size) {
    // Capturing hears every scrolling box on the page. The timer covers a layout that moves without a scroll.
    addEventListener("scroll", look, { capture: true, passive: true });
    addEventListener("resize", look);
    timer = setInterval(look, 1000);
  }
  waiting.add(check);
  return () => {
    waiting.delete(check);
    if (waiting.size) return;
    removeEventListener("scroll", look, { capture: true });
    removeEventListener("resize", look);
    clearInterval(timer);
  };
}

/** True from the moment the element is on the screen or close enough to be scrolled to soon. It stays true. */
function useNear(element: { current: HTMLElement | null }) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near) return;
    const check = () => {
      const box = element.current?.getBoundingClientRect();
      if (!box || (!box.width && !box.height)) return;
      const tall = innerHeight;
      const wide = innerWidth;
      if (box.top < tall * (1 + AHEAD) && box.bottom > -tall && box.left < wide * (1 + AHEAD) && box.right > -wide) setNear(true);
    };
    const stop = watch(check);
    check();
    return stop;
  }, [near, element]);
  return near;
}

function Media(props: { path: string; type: string; format: string; label: string; look?: "pixels" | "wall" }) {
  const { path, type, format, label, look } = props;
  const [url, setUrl] = useState("");
  const [problem, setProblem] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const place = useRef<HTMLSpanElement>(null);
  const near = useNear(place);
  useEffect(() => {
    if (!near) return;
    let made = "";
    let gone = false;
    fileUrl(path, MIME[format] ?? "application/octet-stream").then(
      (found) => {
        if (gone) URL.revokeObjectURL(found);
        else {
          made = found;
          setUrl(found);
        }
      },
      (error: Error) => setProblem(error.message),
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path, format, near]);
  useEffect(() => {
    if (type !== "model" || !url || !canvas.current) return;
    let gone = false;
    let free = () => {};
    showModel(canvas.current, url).then(
      (release) => {
        if (gone) release();
        else free = release;
      },
      () => setProblem("This model can't be shown."),
    );
    return () => {
      gone = true;
      free();
    };
  }, [url, type]);
  if (problem) return <span class="empty">{problem}</span>;
  if (!url)
    return (
      <span class="empty" ref={place} data-waiting={near ? undefined : ""}>
        Loading…
      </span>
    );
  if (type === "model") return <canvas ref={canvas} aria-label={`${label}. Drag to turn it.`} />;
  // biome-ignore lint/a11y/useMediaCaption: generated music and effects have no words to caption.
  if (SOUND.includes(type)) return <audio controls src={url} aria-label={label} />;
  // A wall of one block, which shows whether its edges fit together.
  if (look === "wall") return <span class="wall" role="img" aria-label={label} style={{ backgroundImage: `url(${url})` }} />;
  return <img src={url} alt={label} class={look} />;
}

export function Assets({
  state,
  makes,
  paid,
  price,
  askFirst,
  refresh,
  connect,
}: {
  state: ProjectState;
  /** The types something is connected for. */
  makes: string[];
  /** The types that cost money each time, and the most one of them costs, when that is known. */
  paid: string[];
  price?: number;
  /** The user approves each asset before it is made. */
  askFirst: boolean;
  refresh: () => void;
  connect: () => void;
}) {
  const [left, setLeft] = useState<string[]>([]);
  const [only, setOnly] = useState("");
  const { busy, error, run } = useAction();
  const base = `projects/${state.id}`;
  const open = state.assets.filter(
    (asset) =>
      (asset.proposal || (!asset.current && !asset.problem && !(asset.use && asset.versions.length))) &&
      !asset.needs.length &&
      !ACTIVE.includes(asset.job?.state ?? ""),
  );
  // The types this game has, in the order they are always listed. One type alone needs no choice.
  const kinds = Object.keys(KIND).filter((type) => state.assets.some((asset) => asset.type === type));
  const kind = kinds.length > 1 && kinds.includes(only) ? only : "";
  const shown = kind ? state.assets.filter((asset) => asset.type === kind) : state.assets;
  // With one type shown, the button makes that type only, so nothing out of sight is made.
  const makeable = open.filter((asset) => makes.includes(asset.type) && shown.includes(asset));
  const picked = makeable.filter((asset) => !left.includes(asset.id));
  const chosen = picked.map((asset) => asset.id);
  // Sound effects and music are paid for at ElevenLabs, and everything else that is paid for at Higgsfield.
  const sounds = picked.filter((asset) => paid.includes(asset.type) && asset.type === "sfx").length;
  const tracks = picked.filter((asset) => paid.includes(asset.type) && asset.type === "music");
  // Half a minute a track, or less when the asset allows less: what the studio asks every music maker for.
  const seconds = tracks.reduce((sum, asset) => sum + Math.min(30, asset.limits.maxSeconds ?? 30), 0);
  const charged = picked.filter((asset) => paid.includes(asset.type)).length - sounds - tracks.length;
  const eleven = [
    sounds ? (sounds === 1 ? "1 sound effect" : `${sounds} sound effects`) : "",
    tracks.length ? `${tracks.length === 1 ? "1 music track" : `${tracks.length} music tracks`} of about ${seconds} seconds` : "",
  ].filter(Boolean);
  const missing = [...new Set(open.filter((asset) => !makeable.includes(asset)).map((asset) => KIND[asset.type]!.toLowerCase()))];
  const held = state.assets.filter((asset) => groupOf(asset) === "attention").length;
  const thing = state.mod ? "mod" : "game";
  const proposed = open.filter((asset) => asset.proposal).length;
  const placeholders = open.length - proposed;
  const summary = open.length
    ? [
        placeholders ? `${placeholders} still ${placeholders === 1 ? "uses" : "use"} a ${state.mod ? "stand-in" : "placeholder"}.` : "",
        proposed ? `${proposed} new ${proposed === 1 ? "version is" : "versions are"} proposed.` : "",
        askFirst ? "Nothing is made until you approve it." : "",
        makeable.length && makeable.length < open.length
          ? `Connect WanGP to make the other ${open.length - makeable.length} (${missing.join(", ")}).`
          : "",
        charged
          ? price
            ? `Higgsfield charges up to about $${(charged * price).toFixed(3)} for these.`
            : "Higgsfield charges for these."
          : "",
        eleven.length
          ? `ElevenLabs makes ${eleven.join(" and ")}, which ${sounds + tracks.length === 1 ? "costs" : "cost"} credits from your ElevenLabs plan.${tracks.length ? " Music costs far more credits than a sound effect." : ""}`
          : "",
      ]
        .filter(Boolean)
        .join(" ")
    : held
      ? `${held} ${held === 1 ? "needs" : "need"} your attention below.`
      : "Nothing is waiting for your approval.";
  const made = state.assets.filter((asset) => asset.current).length;
  const toggle = (id: string) => setLeft(left.includes(id) ? left.filter((one) => one !== id) : [...left, id]);
  if (!state.assets.length && state.mod)
    return (
      <p class="blank">
        This mod uses only Minecraft's own pictures. Ask in the chat for an item or block that looks like nothing in the game, and its
        picture is listed here.
      </p>
    );
  if (!state.assets.length) return <p class="blank">The assets this game needs are listed here once its first version is ready.</p>;
  return (
    <div class="assets">
      <header class="bar">
        <div>
          <h2>Assets</h2>
          <p>
            <strong data-test="made">
              {made} of {state.assets.length} {made === 1 ? "is" : "are"} in the {thing}.
            </strong>{" "}
            {summary}
          </p>
        </div>
        {open.length > 0 &&
          (makeable.length ? (
            <button
              type="button"
              class="main"
              data-test="generate"
              disabled={busy || !chosen.length}
              onClick={() =>
                run(async () => {
                  await post(`${base}/generate`, { ids: chosen });
                  refresh();
                })
              }
            >
              Make {chosen.length} {chosen.length === 1 ? "asset" : "assets"}
            </button>
          ) : (
            <button type="button" onClick={connect}>
              {/* Higgsfield makes pictures only, and ElevenLabs sound effects and music. The rest needs WanGP. */}
              Connect WanGP{open.some((asset) => ["image", "sprite", "texture"].includes(asset.type)) ? " or Higgsfield" : ""}
              {open.some((asset) => ["sfx", "music"].includes(asset.type)) ? " or ElevenLabs" : ""} to make them
            </button>
          ))}
      </header>
      <Problem text={error} />
      {kinds.length > 1 && (
        <fieldset class="kinds" data-test="kinds">
          <legend>Show</legend>
          {["", ...kinds].map((type) => (
            <button key={type} type="button" aria-pressed={kind === type} onClick={() => setOnly(type)}>
              {type ? PLURAL[type] : "All"}{" "}
              <small>{type ? state.assets.filter((asset) => asset.type === type).length : state.assets.length}</small>
            </button>
          ))}
        </fieldset>
      )}
      <ul>
        {GROUPS.map(({ id, title }) => {
          const rows = shown.filter((asset) => groupOf(asset) === id);
          if (!rows.length) return null;
          return [
            <li key={id} class={`group ${id}`} data-group={id}>
              <h3>
                {title.replace("game", thing)} <small>{rows.length}</small>
              </h3>
            </li>,
            ...rows.map((asset) => (
              <AssetRow
                key={asset.id}
                asset={asset}
                state={state}
                hostReady={makes.includes(asset.type)}
                charge={
                  paid.includes(asset.type) && asset.use
                    ? price
                      ? `Higgsfield charges up to about $${price.toFixed(3)} for this.`
                      : "Higgsfield charges for this."
                    : ""
                }
                refresh={refresh}
                chosen={makeable.includes(asset) ? chosen.includes(asset.id) : null}
                toggle={() => toggle(asset.id)}
              />
            )),
          ];
        })}
      </ul>
      {state.cost.rows.length > 0 && (
        <section class="cost" data-test="cost">
          <h3>Time on your graphics card</h3>
          <table>
            <thead>
              <tr>
                <th>Type</th>
                <th>Jobs</th>
                <th>Time</th>
                <th>Not used</th>
              </tr>
            </thead>
            <tbody>
              {state.cost.rows.map((row) => (
                <tr key={row.type}>
                  <td>{KIND[row.type]}</td>
                  <td>{row.jobs}</td>
                  <td>{time(row.seconds)}</td>
                  <td>{time(row.wastedSeconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {time(state.cost.seconds)} in all, {Math.round(state.cost.wastedShare * 100)}% on jobs whose result was not used.
          </p>
        </section>
      )}
    </div>
  );
}

function AssetRow(props: {
  asset: AssetState;
  state: ProjectState;
  hostReady: boolean;
  /** What a new picture costs, in a sentence. */
  charge: string;
  refresh: () => void;
  chosen: boolean | null;
  toggle: () => void;
}) {
  const { asset, state, hostReady, charge, refresh, chosen, toggle } = props;
  const { job, use, trial } = asset;
  const [mode, setMode] = useState<"" | "redo" | "edit" | "own">("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const references = useAttachments(state.id, /\.(png|jpe?g|webp)$/i);
  const drop = useDrop(references);
  const { busy: acting, error, run } = useAction();
  // Only one thing changes the game at a time. A mod's pictures can also be chosen while others are tested.
  const busy = acting || (state.work !== null && !(use && state.work.kind === "pictures"));
  const base = `projects/${state.id}`;
  const active = ACTIVE.includes(job?.state ?? "");
  const act = (action: string, body: object) =>
    run(async () => {
      await post(`${base}/${action}`, body);
      refresh();
      setMode("");
    });
  const show = (next: typeof mode, start = "") => {
    setMode(mode === next ? "" : next);
    setText(start);
  };
  const send = (event: Event) => {
    event.preventDefault();
    if (mode === "redo")
      void run(async () => {
        await post(`${base}/generate`, { ids: [asset.id], note: text, references: references.files.map((one) => one.id) });
        references.clear();
        refresh();
        setMode("");
      });
    if (mode === "edit") void act("plan", { id: asset.id, type: asset.type, purpose: asset.purpose, description: text });
    if (mode === "own" && file)
      void run(async () => {
        await upload(`${base}/upload?${new URLSearchParams({ id: asset.id, name: file.name, license: text })}`, file);
        refresh();
        setMode("");
      });
  };
  const conditions = [...asset.needs, ...(job?.state === "quarantined" ? (job.findings ?? []) : [])].flatMap((finding) =>
    (finding.conditions ?? []).map((condition) => ({ ...condition, model: finding.modelId! })),
  );
  // What no confirmation clears, such as a plan that does not allow a game that is sold.
  const barred = asset.needs.filter((finding) => !finding.conditions?.length);
  const unique = conditions.filter((one, at) => conditions.findIndex((other) => other.model === one.model && other.id === one.id) === at);
  const styled = state.info.style?.asset === asset.id;
  const pictures = ["image", "sprite", "texture"].includes(asset.type);
  const stands = standing(asset);
  return (
    <li class="asset" data-asset={asset.id}>
      <header>
        {chosen !== null && (
          <input
            type="checkbox"
            checked={chosen}
            onChange={toggle}
            aria-label={`Make ${asset.id}`}
            title="Make this one with the button above"
          />
        )}
        <div>
          <h3>
            {asset.id} <small>{use ? `${use.kind === "item" ? "Item" : "Block"} picture, ${pixels(use.size)}` : KIND[asset.type]}</small>
          </h3>
          <p>{asset.description}</p>
          <p class="purpose">{asset.purpose}</p>
        </div>
        {!active && (
          <span class={`tag ${stands.tone}`} data-test="standing">
            {stands.text}
          </span>
        )}
        {job && job.state !== "ready" && (
          <span class={`tag ${job.state}`}>{job.finished && job.state === "running" ? "Made, not added yet" : STATE[job.state]}</span>
        )}
      </header>
      {asset.problem && <p class="note warn">{asset.problem}</p>}
      {asset.proposal && (
        <p class="note" data-test="proposal">
          The coding agent proposes a new version: {asset.proposal.note}
          {asset.proposal.references.length > 0 &&
            ` (with ${asset.proposal.references.length} reference ${asset.proposal.references.length === 1 ? "picture" : "pictures"})`}
        </p>
      )}
      {active && job && (
        <div class="progress">
          <progress value={job.percent ?? undefined} max={100} aria-label={`Progress of ${asset.id}`} />
          <span>
            {job.progress}, {time(job.seconds)}
          </span>
          <button type="button" class="quiet" disabled={acting || job.cancelling} onClick={() => act("cancel", { job: job.id })}>
            {job.cancelling ? "Stopping…" : "Cancel"}
          </button>
        </div>
      )}
      {job?.error && job.state !== "ready" && (
        <div class="note warn" data-test="reason">
          <p>{job.error}</p>
          {job.state === "quarantined" && <p>The {use ? "mod" : "game"} still uses what it had before.</p>}
        </div>
      )}
      {trial?.state === "failed" && (
        <div class="note warn" data-test="trial">
          <p>Version {trial.version} is not in the mod, because the mod didn't pass its test with it.</p>
          <p class="why">{trial.why}</p>
          <p class="row">
            <button type="button" disabled={busy} onClick={() => act("use", { id: asset.id, version: trial.version, anyway: true })}>
              Test it again by itself
            </button>
          </p>
        </div>
      )}
      {trial?.state === "held" && (
        <div class="note warn" data-test="trial">
          <p>
            Version {trial.version} is not in the mod yet. {trial.why}
          </p>
          <p class="row">
            {asset.versions.find((one) => one.n === trial.version)?.pixel?.size === 16 && (
              <button type="button" disabled={busy} onClick={() => act("size", { id: asset.id, version: trial.version, size: 32 })}>
                Try 32×32
              </button>
            )}
            <button type="button" disabled={active || !hostReady || busy || asset.needs.length > 0} onClick={() => show("redo")}>
              Make a new picture
            </button>
            <button type="button" disabled={busy} onClick={() => act("use", { id: asset.id, version: trial.version, anyway: true })}>
              Use it anyway
            </button>
          </p>
        </div>
      )}
      {barred.map((finding) => (
        <p key={finding.model} class="note warn" data-test="barred">
          <Linked text={finding.reason} />
        </p>
      ))}
      {unique.length > 0 && (
        <div class="note" data-test="conditions">
          <p>To sell a game with this, confirm that each of these is true:</p>
          {unique.map((condition) => (
            <p key={condition.id} class="row">
              <span>
                <Linked text={condition.text} />
              </span>
              <button type="button" disabled={busy} onClick={() => act("confirm", { model: condition.model, condition: condition.id })}>
                This is true
              </button>
            </p>
          ))}
        </div>
      )}
      {(asset.versions.length > 0 || job?.kept) && (
        <div class="versions">
          {asset.versions.map((version) => (
            <figure key={version.n} class={`${version.n === asset.current ? "current" : ""} ${use ? `both ${use.kind}` : ""}`}>
              <Media
                path={`${base}/file/${asset.id}/${version.n}`}
                type={asset.type}
                format={version.facts.format}
                label={`${asset.id}, version ${version.n}${use ? ", the original" : ""}`}
              />
              {version.pixel && (
                <Media
                  path={`${base}/file/${asset.id}/${version.n}/pixel`}
                  type="texture"
                  format="png"
                  look="pixels"
                  label={`${asset.id}, version ${version.n}, as it looks in the game`}
                />
              )}
              {version.pixel && use?.kind === "block" && (
                <Media
                  path={`${base}/file/${asset.id}/${version.n}/pixel`}
                  type="texture"
                  format="png"
                  look="wall"
                  label={`A wall of ${asset.id}, version ${version.n}`}
                />
              )}
              <figcaption>
                <span>
                  Version {version.n}
                  {version.pixel ? `, ${pixels(version.pixel.size)}` : ""}
                  {version.provenance.source === "user" ? ", yours" : ""}
                </span>
                {version.n === asset.current ? (
                  <strong>In the {use ? "mod" : "game"}</strong>
                ) : trial?.state === "waiting" && trial.version === version.n ? (
                  <strong>{trial.testing ? "Being tested" : "Waiting"}</strong>
                ) : (
                  <button
                    type="button"
                    class="quiet"
                    disabled={busy}
                    onClick={() => act("use", { id: asset.id, version: version.n, anyway: true })}
                  >
                    {version.pixel?.problem ? "Use it anyway" : "Use this"}
                  </button>
                )}
              </figcaption>
              {version.pixel?.seam && (
                <p class="seam" data-test="seam">
                  Its edges don't fit together, so a wall of these blocks will show lines.
                </p>
              )}
            </figure>
          ))}
          {job?.kept && (
            <figure class="kept">
              <Media
                path={`${base}/kept/${job.id}`}
                type={asset.type}
                format={job.kept.split(".").at(-1)!}
                label={`${asset.id}, not used`}
              />
              <figcaption>
                <span>Not in the {use ? "mod" : "game"}</span>
              </figcaption>
            </figure>
          )}
        </div>
      )}
      <div class="row actions">
        {(asset.versions.length > 0 || (job && !active)) && (
          <button
            type="button"
            class="quiet"
            disabled={active || !hostReady || busy || asset.needs.length > 0}
            onClick={() => show("redo")}
          >
            Make again
          </button>
        )}
        <button type="button" class="quiet" disabled={active} onClick={() => show("edit", asset.description)}>
          Edit
        </button>
        <button type="button" class="quiet" onClick={() => show("own")}>
          Use my own file
        </button>
        {use && (
          <button
            type="button"
            class="quiet"
            disabled={busy || active || trial?.state === "waiting"}
            title={use.size === 16 ? "Finer than Minecraft's own pictures, which are 16×16" : "The size of Minecraft's own pictures"}
            onClick={() => act("size", { id: asset.id, size: use.size === 16 ? 32 : 16 })}
          >
            Make it {pixels(use.size === 16 ? 32 : 16)}
          </button>
        )}
        {asset.current > 0 && (
          <button type="button" class="quiet" disabled={busy} onClick={() => act("use", { id: asset.id, version: 0 })}>
            Back to {use ? "the stand-in" : "placeholder"}
          </button>
        )}
        {!use && asset.current > 0 && ["image", "sprite", "texture"].includes(asset.type) && (
          <button
            type="button"
            class="quiet"
            aria-pressed={styled}
            disabled={busy}
            onClick={() => act("style", styled ? {} : { asset: asset.id, version: asset.current })}
          >
            {styled ? "Sets the style" : "Make others match this"}
          </button>
        )}
        <button type="button" class="quiet" disabled={busy || active} onClick={() => act("remove", { id: asset.id })}>
          Remove
        </button>
      </div>
      {mode && (
        <form
          class={drop.dragging && mode === "redo" ? "inline dragging" : "inline"}
          onSubmit={send}
          {...(mode === "redo" ? drop.handlers : {})}
        >
          {mode === "own" && (
            <input
              type="file"
              required
              accept={use ? "image/png" : undefined}
              aria-label="File"
              onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
            />
          )}
          <label>
            {mode === "redo"
              ? "What should change? (optional)"
              : mode === "edit"
                ? use
                  ? "What it should look like"
                  : "What it should look or sound like"
                : "License, or who made it"}
            <input
              value={text}
              required={mode !== "redo"}
              placeholder={mode === "redo" ? "with rusty edges" : mode === "own" ? "I made it, or CC0" : ""}
              onInput={(event) => setText(event.currentTarget.value)}
              onPaste={pictures && mode === "redo" ? (event) => pasted(event, references) : undefined}
            />
          </label>
          {mode === "redo" && pictures && (
            <>
              <Chips attachments={references} />
              <AttachButton attachments={references} label="Add a reference picture" accept="image/png,image/jpeg,image/webp" />
            </>
          )}
          {mode === "redo" && charge && <p class="charge">{charge}</p>}
          <button type="submit" class="main" disabled={busy || (mode === "redo" && references.waiting)}>
            {mode === "redo" ? "Make again" : mode === "edit" ? "Save" : "Add file"}
          </button>
        </form>
      )}
      <Problem text={error} />
    </li>
  );
}
