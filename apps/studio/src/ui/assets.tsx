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
const SOUND = ["music", "sfx", "voice"];
const ACTIVE = ["queued", "running", "disconnected"];

/**
 * What still needs the user or the graphics card comes first: assets being made, then those waiting to be made,
 * then those that need attention, then the ones already in the game. The game's own order is kept within each group.
 */
function inOrder(assets: AssetState[]): AssetState[] {
  const rank = (asset: AssetState) =>
    ACTIVE.includes(asset.job?.state ?? "") ? 0 : asset.proposal ? 1 : asset.current ? 3 : asset.problem || asset.needs.length ? 2 : 1;
  return assets
    .map((asset, at) => ({ asset, at }))
    .sort((a, b) => rank(a.asset) - rank(b.asset) || a.at - b.at)
    .map(({ asset }) => asset);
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

function Media({ path, type, format, label }: { path: string; type: string; format: string; label: string }) {
  const [url, setUrl] = useState("");
  const [problem, setProblem] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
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
  }, [path, format]);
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
  if (!url) return <span class="empty">Loading…</span>;
  if (type === "model") return <canvas ref={canvas} aria-label={`${label}. Drag to turn it.`} />;
  // biome-ignore lint/a11y/useMediaCaption: generated music and effects have no words to caption.
  if (SOUND.includes(type)) return <audio controls src={url} aria-label={label} />;
  return <img src={url} alt={label} />;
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
  const { busy, error, run } = useAction();
  const base = `projects/${state.id}`;
  const open = state.assets.filter(
    (asset) => (asset.proposal || (!asset.current && !asset.problem)) && !asset.needs.length && !ACTIVE.includes(asset.job?.state ?? ""),
  );
  const makeable = open.filter((asset) => makes.includes(asset.type));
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
  const held = state.assets.filter((asset) => !asset.current && (asset.problem || asset.needs.length)).length;
  const proposed = open.filter((asset) => asset.proposal).length;
  const placeholders = open.length - proposed;
  const summary = open.length
    ? [
        placeholders ? `${placeholders} still ${placeholders === 1 ? "uses" : "use"} a placeholder.` : "",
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
  const toggle = (id: string) => setLeft(left.includes(id) ? left.filter((one) => one !== id) : [...left, id]);
  if (!state.assets.length) return <p class="blank">The assets this game needs are listed here once its first version is ready.</p>;
  return (
    <div class="assets">
      <header class="bar">
        <div>
          <h2>Assets</h2>
          <p>{summary}</p>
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
              Connect WanGP, Higgsfield or ElevenLabs to make them
            </button>
          ))}
      </header>
      <Problem text={error} />
      <ul>
        {inOrder(state.assets).map((asset) => (
          <AssetRow
            key={asset.id}
            asset={asset}
            state={state}
            hostReady={makes.includes(asset.type)}
            refresh={refresh}
            chosen={makeable.includes(asset) ? chosen.includes(asset.id) : null}
            toggle={() => toggle(asset.id)}
          />
        ))}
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
  refresh: () => void;
  chosen: boolean | null;
  toggle: () => void;
}) {
  const { asset, state, hostReady, refresh, chosen, toggle } = props;
  const { job } = asset;
  const [mode, setMode] = useState<"" | "redo" | "edit" | "own">("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const references = useAttachments(state.id, /\.(png|jpe?g|webp)$/i);
  const drop = useDrop(references);
  const { busy: acting, error, run } = useAction();
  // Only one thing changes the game at a time.
  const busy = acting || state.work !== null;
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
  return (
    <li class="asset" data-asset={asset.id}>
      <header>
        {chosen !== null && <input type="checkbox" checked={chosen} onChange={toggle} aria-label={`Make ${asset.id}`} />}
        <div>
          <h3>
            {asset.id} <small>{KIND[asset.type]}</small>
          </h3>
          <p>{asset.description}</p>
          <p class="purpose">{asset.purpose}</p>
        </div>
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
          {job.state === "quarantined" && <p>The game still uses what it had before.</p>}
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
            <figure key={version.n} class={version.n === asset.current ? "current" : ""}>
              <Media
                path={`${base}/file/${asset.id}/${version.n}`}
                type={asset.type}
                format={version.facts.format}
                label={`${asset.id}, version ${version.n}`}
              />
              <figcaption>
                <span>
                  Version {version.n}
                  {version.provenance.source === "user" ? ", yours" : ""}
                </span>
                {version.n === asset.current ? (
                  <strong>In the game</strong>
                ) : (
                  <button type="button" class="quiet" disabled={busy} onClick={() => act("use", { id: asset.id, version: version.n })}>
                    Use this
                  </button>
                )}
              </figcaption>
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
                <span>Not in the game</span>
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
        {asset.current > 0 && (
          <button type="button" class="quiet" disabled={busy} onClick={() => act("use", { id: asset.id, version: 0 })}>
            Back to placeholder
          </button>
        )}
        {asset.current > 0 && ["image", "sprite", "texture"].includes(asset.type) && (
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
            <input type="file" required aria-label="File" onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} />
          )}
          <label>
            {mode === "redo"
              ? "What should change? (optional)"
              : mode === "edit"
                ? "What it should look or sound like"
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
          <button type="submit" class="main" disabled={busy || (mode === "redo" && references.waiting)}>
            {mode === "redo" ? "Make again" : mode === "edit" ? "Save" : "Add file"}
          </button>
        </form>
      )}
      <Problem text={error} />
    </li>
  );
}
