import { useState } from "preact/hooks";
import { type ProjectState, post, type StudioState } from "./api.ts";
import { Problem, useAction, when } from "./bits.tsx";
import { GamePage } from "./page.tsx";

export function History({ state, refresh }: { state: ProjectState; refresh: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <div class="page">
      <h2>Earlier versions</h2>
      <p>
        {state.mod ? "Going back tests that version in the game again, which takes a few minutes." : "Going back also restores the assets."}{" "}
        Nothing in this list is ever lost.
      </p>
      <Problem text={error} />
      <ol class="history">
        {state.checkpoints.map((checkpoint, at) => (
          <li key={checkpoint.id}>
            <div>
              <strong>{checkpoint.label}</strong>
              <span>
                {when(checkpoint.date)}
                {checkpoint.passed ? "" : ", not tested"}
              </span>
            </div>
            {at === 0 ? (
              <span>Now</span>
            ) : (
              <button
                type="button"
                disabled={busy || state.work !== null}
                onClick={() =>
                  run(async () => {
                    await post(`projects/${state.id}/restore`, { checkpoint: checkpoint.id });
                    refresh();
                  })
                }
              >
                Go back to this
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

const Old = () => (
  <p class="note warn" data-test="release-old">
    This release is older than the game. Make the release again before you upload it.
  </p>
);

export function Rename({ state, refresh }: { state: ProjectState; refresh: () => void }) {
  const { busy, error, run } = useAction();
  const [name, setName] = useState(state.info.name);
  return (
    <form
      class="stack"
      data-test="rename"
      onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          await post(`projects/${state.id}/rename`, { name });
          refresh();
        });
      }}
    >
      <label>
        Name of the {state.mod ? "mod" : "game"}
        <input value={name} maxLength={60} required onInput={(event) => setName(event.currentTarget.value)} />
      </label>
      {name.trim() !== state.info.name && (
        <div class="row">
          <button type="submit" disabled={busy || state.work !== null || !name.trim()}>
            {busy ? "Renaming…" : "Rename"}
          </button>
          <span>
            {state.mod
              ? "Players see this name in their list of mods. Don't start it with Minecraft."
              : "Used in the credits, the AI disclosure and the game page. Ask in the chat to change a title drawn inside the game."}
          </span>
        </div>
      )}
      <Problem text={error} />
    </form>
  );
}

export function Release({ state, studio, refresh }: { state: ProjectState; studio: StudioState; refresh: () => void }) {
  const make = useAction();
  const send = useAction();
  const [target, setTarget] = useState(studio.itch[state.id] ?? "");
  const [version, setVersion] = useState("1.0.0");
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState<{ channel: string; version: string; link: string } | null>(null);
  const base = `projects/${state.id}`;
  const selling = state.info.intent === "commercial";
  // The game's itch.io page, once it has been uploaded there.
  const uploaded = studio.itch[state.id];
  const page = sent?.link ?? (uploaded ? `https://${uploaded.split("/")[0]}.itch.io/${uploaded.split("/")[1]}` : "");
  return (
    <div class="page">
      <h2>Release</h2>
      {page && (
        <p class="note good itch-page" data-test="itch-page">
          On itch.io:{" "}
          <a href={page} target="_blank" rel="noopener noreferrer">
            {page}
          </a>
        </p>
      )}
      <Rename state={state} refresh={refresh} />
      <label>
        Plan for this game
        <select
          value={state.info.intent}
          disabled={make.busy || state.work !== null}
          onChange={(event) => {
            const intent = event.currentTarget.value;
            void make.run(async () => {
              await post(`${base}/intent`, { intent });
              refresh();
            });
          }}
        >
          <option value="commercial">Sell it</option>
          <option value="non-commercial">Never sell it</option>
        </select>
      </label>
      {state.problems.length > 0 && (
        <section class="note warn" data-test="blocked">
          <p>{selling ? "Replace or clear these before you sell the game:" : "Replace these before release:"}</p>
          <ul>
            {state.problems.map((problem) => (
              <li key={problem.asset}>
                <strong>{problem.asset}</strong>: {problem.findings.map((finding) => finding.reason).join(" ")}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section class="stack">
        <h3>Make the web build</h3>
        <p>The finished files are played once more, then put in a folder that runs on any web host.</p>
        <div>
          <button
            type="button"
            class="main"
            data-test="release"
            disabled={make.busy || state.work !== null || state.problems.length > 0}
            onClick={() =>
              make.run(async () => {
                await post(`${base}/release`);
                refresh();
              })
            }
          >
            {make.busy ? "Working…" : "Make the release"}
          </button>
        </div>
        <Problem text={make.error} />
        {state.release && (
          <p class="note good" data-test="released">
            Made {when(new Date(state.release.made).toISOString())}, in <code>{state.release.folder}</code>
          </p>
        )}
        {state.release?.old && <Old />}
        {state.release?.uploaded?.old && (
          <p class="note warn" data-test="upload-old">
            Version {state.release.uploaded.version} on itch.io was made before this release. Upload again to update it.
          </p>
        )}
      </section>
      <section class="stack">
        <h3>AI disclosure</h3>
        <p>itch.io asks what was made with AI. These answers are filled in with the game page below.</p>
        <pre>{state.disclosure}</pre>
      </section>
      <GamePage
        state={state}
        target={target}
        setTarget={setTarget}
        signedIn={studio.itchSignedIn}
        canOpen={studio.canShowWindow}
        refresh={refresh}
      />
      {state.release && (
        <section class="stack">
          <h3>Upload to itch.io</h3>
          <p>
            Uploads go through butler, itch.io's upload tool. Once, before your first upload, install it from{" "}
            <a href="https://itch.io/docs/butler/installing.html" target="_blank" rel="noopener noreferrer">
              itch.io/docs/butler
            </a>{" "}
            and run <code>butler login</code> in a terminal. The game's page must exist first: create it at{" "}
            <a href="https://itch.io/game/new" target="_blank" rel="noopener noreferrer">
              itch.io/game/new
            </a>{" "}
            as an HTML project, and save it as a draft until you're ready. The upload sends the game itself. Its text and pictures are under
            Game page. You set the price and publish on itch.io.
          </p>
          <form
            class="stack"
            onSubmit={(event) => {
              event.preventDefault();
              setSent(null);
              setAsking(true);
            }}
          >
            <label>
              itch.io project
              <input
                value={target}
                placeholder="username/game"
                required
                onInput={(event) => {
                  setTarget(event.currentTarget.value.trim());
                  setAsking(false);
                }}
              />
            </label>
            <label>
              Version
              <input
                value={version}
                required
                onInput={(event) => {
                  setVersion(event.currentTarget.value.trim());
                  setAsking(false);
                }}
              />
            </label>
            {!asking && (
              <div>
                <button type="submit">Upload…</button>
              </div>
            )}
          </form>
          {asking && (
            <div class="note" data-test="confirm-upload">
              {state.release.old && <Old />}
              <p>
                Upload version <strong>{version}</strong> to <strong>{target}</strong>? If that page is public, players get this version
                right away. Its price and visibility stay as they are.
              </p>
              <div class="row">
                <button
                  type="button"
                  class="main"
                  disabled={send.busy}
                  onClick={() =>
                    send.run(async () => {
                      setSent(await post(`${base}/publish`, { target, version, confirm: `${target}@${version}` }));
                      setAsking(false);
                      refresh();
                    })
                  }
                >
                  {send.busy ? "Uploading…" : `Upload to ${target}`}
                </button>
                <button type="button" disabled={send.busy} onClick={() => setAsking(false)}>
                  Not yet
                </button>
              </div>
              {/* Shown inside the box, next to the button that caused it, so it can't be missed below the fold. */}
              <Problem text={send.error} />
            </div>
          )}
          {!asking && <Problem text={send.error} />}
          {sent && (
            <p class="note good">
              Version {sent.version} is on the {sent.channel} channel:{" "}
              <a href={sent.link} target="_blank" rel="noreferrer">
                {sent.link}
              </a>
            </p>
          )}
        </section>
      )}
    </div>
  );
}
