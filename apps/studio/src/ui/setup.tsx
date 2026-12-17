import { useState } from "preact/hooks";
import { post, type StudioState } from "./api.ts";
import { Dialog, Problem, useAction } from "./bits.tsx";

export function HostForm({ state, refresh }: { state: StudioState; refresh: () => void }) {
  const { host } = state;
  const { busy, error, run } = useAction();
  const [address, setAddress] = useState(host?.address ?? "http://127.0.0.1:7860");
  const [password, setPassword] = useState("");
  const [isPrivate, setPrivate] = useState(host?.networkIsPrivate ?? false);
  const save = (event: Event) => {
    event.preventDefault();
    void run(async () => {
      await post("host", { address, password, networkIsPrivate: isPrivate });
      setPassword("");
      refresh();
    });
  };
  const open = address.startsWith("http://") && !/^http:\/\/(localhost|127\.|\[::1\])/.test(address);
  return (
    <form onSubmit={save} class="stack">
      <p>
        WanGP runs on your own computer with a graphics card, and makes the pictures, 3D models and sounds. Games can be built without it,
        with placeholder art.
      </p>
      {host && <HostStatus state={state} />}
      <label>
        Address
        <input value={address} onInput={(event) => setAddress(event.currentTarget.value)} spellcheck={false} required />
      </label>
      {open && (
        <label class="check">
          <input type="checkbox" checked={isPrivate} onChange={(event) => setPrivate(event.currentTarget.checked)} />
          This address is on a private network I trust, such as my home or Tailscale. Nothing on it is encrypted.
        </label>
      )}
      <label>
        Password, if WanGP asks for one
        <input
          type="password"
          autocomplete="off"
          value={password}
          placeholder={host ? "Leave empty to keep the saved one" : ""}
          onInput={(event) => setPassword(event.currentTarget.value)}
        />
      </label>
      <Problem text={error} />
      <div class="row">
        <button type="submit" class="main" disabled={busy}>
          {busy ? "Checking…" : host ? "Save and check" : "Connect"}
        </button>
        {host ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await post("host/remove");
                refresh();
              })
            }
          >
            Disconnect
          </button>
        ) : (
          !state.hostSkipped && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await post("host/remove");
                  refresh();
                })
              }
            >
              Continue without it
            </button>
          )
        )}
      </div>
    </form>
  );
}

export function HostStatus({ state }: { state: StudioState }) {
  const { host } = state;
  if (!host) return null;
  const { health } = host;
  if (!health) return <p class="note">Checking WanGP…</p>;
  return (
    <div class={`note ${health.ready ? "good" : "warn"}`} data-test="host-status">
      {health.ready ? `Ready. WanGP ${health.version} on ${health.gpu}.` : `Not ready. ${health.reason}`}
      {health.warning && <p>{health.warning}</p>}
      {host.note && <p>{host.note}</p>}
    </div>
  );
}

type AgentChoiceProps = { state: StudioState; refresh: () => void };

/** Every supported coding agent, whether it is ready, and how to fix it when it isn't. */
export function AgentChoice({ state, refresh }: AgentChoiceProps) {
  const { busy, error, run } = useAction();
  const choose = (agent: string) =>
    void run(async () => {
      await post("agent", { agent });
      refresh();
    });
  return (
    <div class="stack" data-test="agents">
      <ul class="agents">
        {state.agents.map((agent) => {
          const { status } = agent;
          return (
            <li key={agent.id} class={agent.chosen ? "chosen" : ""}>
              <label class="check">
                <input
                  type="radio"
                  name="agent"
                  value={agent.id}
                  checked={agent.chosen}
                  disabled={busy}
                  onChange={() => choose(agent.id)}
                  data-test={`agent-${agent.id}`}
                />
                <strong>{agent.name}</strong>
                <span class={`badge ${status?.ready ? "good" : ""}`}>
                  {!status ? "Checking…" : status.ready ? `Ready, ${status.version}` : status.version ? "Not signed in" : "Not installed"}
                </span>
              </label>
              {status && !status.ready && <p class="note">{status.reason.split(" Game Studio can also use")[0]}</p>}
              {status?.ready && agent.old && (
                <p class="note warn">This version is older than the one Game Studio was tested with. Update it if a request fails.</p>
              )}
            </li>
          );
        })}
      </ul>
      <p class="note">
        The chosen agent builds and changes every game, on your own account, and runs commands in the game's folder. Claude Code is the one
        Game Studio is tested with most. Switching starts a new conversation for each game; earlier versions stay in History.
      </p>
      <Problem text={error} />
      <div class="row">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await post("agent");
              refresh();
            })
          }
        >
          {busy ? "Checking…" : "Check again"}
        </button>
      </div>
    </div>
  );
}

export function Settings({ state, refresh, close }: { state: StudioState; refresh: () => void; close: () => void }) {
  const { error, run } = useAction();
  const save = (name: "repairs" | "minutes") => (event: { currentTarget: HTMLInputElement }) => {
    const value = Number(event.currentTarget.value);
    void run(async () => {
      await post("limits", { ...state.limits, [name]: value });
      refresh();
    });
  };
  return (
    <Dialog title="Settings" close={close}>
      <section>
        <h3>Coding agent</h3>
        <AgentChoice state={state} refresh={refresh} />
      </section>
      <section>
        <h3>WanGP</h3>
        <HostForm state={state} refresh={refresh} />
      </section>
      <section class="stack">
        <h3>Effort for each request</h3>
        <label>
          Tries to fix a game that fails its test
          <input type="number" min="0" max="10" value={state.limits.repairs} onChange={save("repairs")} />
        </label>
        <label>
          Longest time, in minutes
          <input type="number" min="1" max="240" value={state.limits.minutes} onChange={save("minutes")} />
        </label>
        <Problem text={error} />
        <p class="note">Games are saved in {state.folder}</p>
      </section>
      <section class="stack">
        <h3>Art and sound</h3>
        <label class="check">
          <input
            type="checkbox"
            data-test="ask-before-making"
            checked={state.limits.askBeforeMaking}
            onChange={(event) => {
              const askBeforeMaking = event.currentTarget.checked;
              void run(async () => {
                await post("limits", { ...state.limits, askBeforeMaking });
                refresh();
              });
            }}
          />
          Ask before making art and sound
        </label>
        <p class="note">
          Turn this on when each asset costs money, for example with a paid generation service. When it is off, the studio makes a game's
          new assets as soon as each change is ready.
        </p>
      </section>
      <section class="stack" id="about">
        <h3>About</h3>
        <p>
          Game Studio builds games with a coding agent on your computer (Claude Code, Codex, OpenCode, Gemini CLI or Grok Build), using your
          own account. It is open source under the Apache 2.0 license.
        </p>
        <p>
          Pictures, 3D models and sounds are made by{" "}
          <a href="https://github.com/deepbeepmeep/Wan2GP" target="_blank" rel="noreferrer">
            WanGP
          </a>{" "}
          and its assistant Deepy, on your own computer and under{" "}
          <a href="https://github.com/deepbeepmeep/Wan2GP/blob/main/LICENSE.txt" target="_blank" rel="noreferrer">
            WanGP's own license
          </a>
          . WanGP is a separate project. Its author did not make or endorse Game Studio. Game Studio never charges for rendering.
        </p>
        <p>
          Game-building guides come from{" "}
          <a href="https://github.com/gamedev-skills/awesome-gamedev-agent-skills" target="_blank" rel="noreferrer">
            awesome-gamedev-agent-skills
          </a>{" "}
          (Apache 2.0).
        </p>
      </section>
    </Dialog>
  );
}
