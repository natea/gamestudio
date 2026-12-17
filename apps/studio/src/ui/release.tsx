import { useState } from "preact/hooks";
import { type ProjectState, post, type StudioState } from "./api.ts";
import { Problem, useAction, when } from "./bits.tsx";

export function History({ state, refresh }: { state: ProjectState; refresh: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <div class="page">
      <h2>Earlier versions</h2>
      <p>Going back also restores the assets. Nothing in this list is ever lost.</p>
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

export function Release({ state, studio, refresh }: { state: ProjectState; studio: StudioState; refresh: () => void }) {
  const make = useAction();
  const send = useAction();
  const [target, setTarget] = useState(studio.itch[state.id] ?? "");
  const [version, setVersion] = useState("1.0.0");
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState<{ channel: string; version: string; link: string } | null>(null);
  const base = `projects/${state.id}`;
  const selling = state.info.intent === "commercial";
  return (
    <div class="page">
      <h2>Release</h2>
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
      </section>
      <section class="stack">
        <h3>AI disclosure</h3>
        <p>itch.io asks what was made with AI. Fill in its form with these answers.</p>
        <pre>{state.disclosure}</pre>
      </section>
      {state.release && (
        <section class="stack">
          <h3>Upload to itch.io</h3>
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
                    })
                  }
                >
                  {send.busy ? "Uploading…" : `Upload to ${target}`}
                </button>
                <button type="button" disabled={send.busy} onClick={() => setAsking(false)}>
                  Not yet
                </button>
              </div>
            </div>
          )}
          <Problem text={send.error} />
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
