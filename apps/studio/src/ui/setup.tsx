import type { AgentModel } from "@studio/agent-runner";
import { useEffect, useState } from "preact/hooks";
import { post, type StudioState } from "./api.ts";
import { Dialog, Problem, useAction, when } from "./bits.tsx";
import { MinecraftSettings } from "./mod.tsx";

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

/** Making pictures with the user's own Higgsfield API key. */
export function HiggsfieldForm({ state, refresh }: { state: StudioState; refresh: () => void }) {
  const { higgsfield } = state;
  const { busy, error, run } = useAction();
  const [key, setKey] = useState("");
  const send = (path: string, body: object = {}) =>
    void run(async () => {
      await post(path, body);
      setKey("");
      refresh();
    });
  return (
    <form
      class="stack"
      data-test="higgsfield"
      onSubmit={(event) => {
        event.preventDefault();
        send("higgsfield", { key });
      }}
    >
      <p>A Higgsfield API key reaches one reviewed model, Z-Image Turbo. It charges your Higgsfield API balance for each picture.</p>
      <HiggsfieldStatus state={state} />
      <label>
        API key
        <input
          type="password"
          autocomplete="off"
          value={key}
          placeholder={higgsfield ? "Leave empty to keep the saved one" : "Paste the API key here"}
          required={!higgsfield}
          onInput={(event) => setKey(event.currentTarget.value)}
          data-test="higgsfield-key"
        />
      </label>
      <p class="note">
        Paste the API key copied from open.higgsfield.ai. Paste it as-is. Make a key and add to its balance at{" "}
        <a href="https://open.higgsfield.ai/api-keys" target="_blank" rel="noreferrer">
          open.higgsfield.ai
        </a>
        . That balance is separate from a Higgsfield plan's credits. The key is kept where Settings says secrets are kept, under This
        studio. The descriptions of your assets are sent to Higgsfield, which may train on them and on the pictures.
      </p>
      <Problem text={error} />
      <div class="row">
        <button type="submit" class="main" disabled={busy} data-test="higgsfield-save">
          {busy ? "Checking…" : higgsfield ? "Save and check" : "Connect API key"}
        </button>
        {higgsfield && (
          <button type="button" disabled={busy} onClick={() => send("higgsfield/remove")}>
            Disconnect
          </button>
        )}
      </div>
    </form>
  );
}

/** Who makes the pictures, out of what is connected. */
export function PicturesChoice({ state, refresh }: { state: StudioState; refresh: () => void }) {
  const { busy, error, run } = useAction();
  if (!state.higgsfield && !state.higgsfieldPlan) return null;
  return (
    <>
      <label>
        Pictures are made by
        <select
          value={state.pictures}
          disabled={busy}
          onChange={(event) => {
            const maker = event.currentTarget.value;
            void run(async () => {
              await post("pictures", { maker });
              refresh();
            });
          }}
          data-test="pictures"
        >
          {state.higgsfieldPlan && <option value="higgsfield-plan">Higgsfield, with your plan</option>}
          {state.higgsfield && <option value="higgsfield">Higgsfield, with an API key</option>}
          <option value="wangp">WanGP</option>
        </select>
      </label>
      <Problem text={error} />
    </>
  );
}

/** Making pictures with the Higgsfield CLI's own sign-in, which spends the plan's credits. */
export function HiggsfieldPlanForm({ state, refresh }: { state: StudioState; refresh: () => void }) {
  const plan = state.higgsfieldPlan;
  const { busy, error, run } = useAction();
  const send = (path: string, body: object = {}) =>
    void run(async () => {
      await post(path, body);
      refresh();
    });
  return (
    <div class="stack" data-test="higgsfield-plan">
      <p>
        The Higgsfield program on this computer reaches the better picture models and spends your plan's credits. They follow the game's
        style and make transparent sprites themselves.
      </p>
      <PlanStatus state={state} />
      {plan && (
        <label>
          Picture model
          <select
            value={plan.model}
            disabled={busy}
            onChange={(event) => send("higgsfield-plan", { model: event.currentTarget.value })}
            data-test="plan-model"
          >
            {plan.models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <p class="note">
        Install the program from{" "}
        <a href="https://higgsfield.ai/cli" target="_blank" rel="noreferrer">
          higgsfield.ai/cli
        </a>{" "}
        and run <code>higgsfield auth login</code> in a terminal once. You don't need the skills that page also offers. The studio never
        sees that sign-in. The descriptions of your assets and the game's style picture are sent to Higgsfield, which may train on them and
        on the pictures.
      </p>
      <Problem text={error} />
      <div class="row">
        <button type="button" class="main" disabled={busy} onClick={() => send("higgsfield-plan")} data-test="plan-connect">
          {busy ? "Checking…" : plan ? "Check again" : "Connect"}
        </button>
        {plan && (
          <button type="button" disabled={busy} onClick={() => send("higgsfield-plan/remove")}>
            Disconnect
          </button>
        )}
      </div>
    </div>
  );
}

export function PlanStatus({ state }: { state: StudioState }) {
  const plan = state.higgsfieldPlan;
  if (!plan) return <p class="note">Not connected.</p>;
  const { health } = plan;
  if (!health) return <p class="note">Checking Higgsfield…</p>;
  const left = health.balance ? ` You have ${health.balance.credits} credits left, about $${(health.balance.usd ?? 0).toFixed(2)}.` : "";
  return (
    <div class={`note ${health.ready ? "good" : "warn"}`} data-test="plan-status">
      {health.ready
        ? `Higgsfield is signed in.${health.price ? ` A picture costs about $${health.price.usd.toFixed(3)}.` : ""}${left}`
        : `Higgsfield is not ready. ${health.reason}`}
    </div>
  );
}

export function HiggsfieldStatus({ state }: { state: StudioState }) {
  const { higgsfield } = state;
  if (!higgsfield) return <p class="note">Not connected. Add your API key.</p>;
  const { health, note } = higgsfield;
  if (!health) return <p class="note">Checking Higgsfield…</p>;
  return (
    <div class={`note ${health.ready ? "good" : "warn"}`} data-test="higgsfield-status">
      {health.ready
        ? `Higgsfield accepts your key.${health.price ? ` A picture costs up to about $${health.price.usd.toFixed(3)}.` : ""} It does not tell the studio your balance.`
        : `Higgsfield is not ready. ${health.reason}`}
      {note && <p>{note}</p>}
    </div>
  );
}

/** Making sound effects with the user's own ElevenLabs API key. */
export function ElevenLabsForm({ state, refresh }: { state: StudioState; refresh: () => void }) {
  const { elevenlabs } = state;
  const { busy, error, run } = useAction();
  const [key, setKey] = useState("");
  const send = (path: string, body: object = {}) =>
    void run(async () => {
      await post(path, body);
      setKey("");
      refresh();
    });
  return (
    <form
      class="stack"
      data-test="elevenlabs"
      onSubmit={(event) => {
        event.preventDefault();
        send("elevenlabs", { key });
      }}
    >
      <p>
        ElevenLabs makes sound effects, and music on a paid plan, on its own computers, so you need no graphics card for them. Voices and 3D
        models still need WanGP.
      </p>
      <ul>
        <li>The descriptions of your sounds and music are sent to ElevenLabs.</li>
        <li>Each sound or track costs credits from your own ElevenLabs plan, and none is made until you approve it.</li>
        <li>
          The sounds may be used only inside a game, not shared as standalone files or as a sound library. A game you sell needs a paid
          ElevenLabs plan. The free plan is only for games set to "Never sell it".
        </li>
        <li>
          Music needs a paid ElevenLabs plan. Tracks may be used only inside a game, not shared as standalone tracks or as a music library.
          A game that earns money may use them only while the game has earned under US$500,000 and all your games together under
          US$1,000,000 a year. Above that, it needs ElevenLabs' Enterprise Music plan.
        </li>
      </ul>
      <ElevenLabsStatus state={state} />
      {elevenlabs?.health?.ready && (
        <label>
          Sound effects are made by
          <select
            value={state.sounds}
            disabled={busy}
            onChange={(event) => send("sounds", { maker: event.currentTarget.value })}
            data-test="sounds"
          >
            <option value="elevenlabs">ElevenLabs</option>
            <option value="wangp">WanGP</option>
          </select>
        </label>
      )}
      {elevenlabs?.health?.ready &&
        (elevenlabs.health.music ? (
          <label>
            Music is made by
            <select
              value={state.music}
              disabled={busy}
              onChange={(event) => send("music", { maker: event.currentTarget.value })}
              data-test="music"
            >
              <option value="wangp">WanGP</option>
              <option value="elevenlabs">ElevenLabs</option>
            </select>
          </label>
        ) : (
          <p class="note" data-test="music-needs">
            Music can't be made at ElevenLabs with this key: it needs a paid plan. Music stays with WanGP.
          </p>
        ))}
      <label>
        API key
        <input
          type="password"
          autocomplete="off"
          value={key}
          placeholder={elevenlabs ? "Leave empty to keep the saved one" : "Paste the key here"}
          required={!elevenlabs}
          onInput={(event) => setKey(event.currentTarget.value)}
          data-test="elevenlabs-key"
        />
      </label>
      <p class="note">
        Make a key at{" "}
        <a href="https://elevenlabs.io/app/developers/api-keys" target="_blank" rel="noreferrer">
          elevenlabs.io
        </a>
        . If you limit what the key may do, turn on Restrict Key and give it access to Sound Effects and User. Checking the key spends no
        credits. It is kept in this computer's keychain. See{" "}
        <a href="https://elevenlabs.io/creative-terms" target="_blank" rel="noreferrer">
          ElevenLabs' terms for sound effects
        </a>{" "}
        and{" "}
        <a href="https://elevenlabs.io/music-terms" target="_blank" rel="noreferrer">
          for music
        </a>
        .
      </p>
      <Problem text={error} />
      <div class="row">
        <button type="submit" class="main" disabled={busy} data-test="elevenlabs-save">
          {busy ? "Checking…" : elevenlabs ? "Save and check" : "Connect"}
        </button>
        {elevenlabs && (
          <button type="button" disabled={busy} onClick={() => send("elevenlabs/remove")}>
            Remove key
          </button>
        )}
      </div>
    </form>
  );
}

export function ElevenLabsStatus({ state }: { state: StudioState }) {
  const { elevenlabs } = state;
  if (!elevenlabs) return <p class="note">Not connected. Add your API key.</p>;
  const { health, note } = elevenlabs;
  if (!health) return <p class="note">Checking ElevenLabs…</p>;
  // A plan in the answer means ElevenLabs took the key, whatever else is wrong.
  const plan = health.plan !== undefined && `Plan: ${health.plan}. ${(health.balance?.credits ?? 0).toLocaleString("en-US")} credits left.`;
  return (
    <div class={`note ${health.ready ? "good" : "warn"}`} data-test="elevenlabs-status">
      {health.ready
        ? `ElevenLabs accepts your key. ${plan}${health.nonCommercial ? ' The free plan allows non-commercial use only, so sounds are made only for games set to "Never sell it". A game you sell needs a paid plan.' : ""}`
        : plan
          ? `ElevenLabs accepts your key, but can't make sounds for a game yet. ${health.reason} ${plan}`
          : `ElevenLabs is not ready. ${health.reason}`}
      {note && <p>{note}</p>}
    </div>
  );
}

/** The lists already loaded, so that Settings opens with them. They are still asked for again. */
const lists = new Map<string, AgentModel[]>();
/** More models than this are searched by typing. */
const MOST_IN_MENU = 40;
/** The menu's entry for typing a name. No model is called this, because names have no spaces. */
const OTHER = "type a name";

/** The agent's models as a menu, or a text field when it can't list them or lists very many. */
function ModelName({ agent, name, setName }: { agent: StudioState["agents"][number]; name: string; setName: (name: string) => void }) {
  const [models, setModels] = useState(lists.get(agent.id));
  const [typing, setTyping] = useState(false);
  const ready = agent.status?.ready === true;
  useEffect(() => {
    if (!ready) return;
    let gone = false;
    post<AgentModel[]>("agent/models", { agent: agent.id })
      .catch(() => [])
      .then((found) => {
        lists.set(agent.id, found);
        if (!gone) setModels(found);
      });
    return () => {
      gone = true;
    };
  }, [agent.id, ready]);

  const own = `${agent.name}'s own default`;
  if (ready && !models)
    return (
      <label>
        Model
        <select disabled>
          <option>Getting the list of models…</option>
        </select>
      </label>
    );
  const menu = ready && models && models.length > 0 && models.length <= MOST_IN_MENU ? models : null;
  const chosen = menu?.find((one) => one.name === name);
  const other = typing || (name !== "" && !chosen);
  const usual = menu?.find((one) => one.isDefault);
  const field = (
    <input
      id="agent-model"
      value={name}
      onInput={(event) => setName(event.currentTarget.value)}
      placeholder={own}
      spellcheck={false}
      list={menu ? undefined : "agent-models"}
      aria-label={menu ? "Model name" : undefined}
      data-test="model-name"
    />
  );
  if (!menu)
    return (
      <>
        <label for="agent-model">
          Model
          {field}
        </label>
        <datalist id="agent-models">
          {(ready ? (models ?? []) : []).map((one) => (
            <option key={one.name} value={one.name} />
          ))}
        </datalist>
        <p class="note">
          {agent.model.hint}
          {ready && models && models.length > 0 && ` Type to search ${models.length} models.`}
        </p>
      </>
    );
  return (
    <>
      <label>
        Model
        <select
          value={other ? OTHER : name}
          onChange={(event) => {
            const picked = event.currentTarget.value;
            setTyping(picked === OTHER);
            setName(picked === OTHER ? "" : picked);
          }}
          data-test="model-menu"
        >
          <option value="">{usual ? `${own} (now ${usual.label})` : own}</option>
          {menu.map((one) => (
            <option key={one.name} value={one.name}>
              {one.about ? `${one.label}: ${one.about}` : one.label}
            </option>
          ))}
          <option value={OTHER}>Other: type a name</option>
        </select>
      </label>
      {other && field}
      {other && <p class="note">{agent.model.hint}</p>}
    </>
  );
}

/** Which model the chosen agent uses: its own default, one it names, or one on the user's own server. */
function ModelForm({ agent, refresh }: { agent: StudioState["agents"][number]; refresh: () => void }) {
  const { model } = agent;
  const { busy, error, run } = useAction();
  const [name, setName] = useState(model.name);
  const [own, setOwn] = useState(model.server !== null);
  const [address, setAddress] = useState(model.server?.address ?? "");
  const [key, setKey] = useState("");
  const [context, setContext] = useState(String(model.server?.context ?? ""));
  const [isPrivate, setPrivate] = useState(model.server?.networkIsPrivate ?? false);
  const [sees, setSees] = useState(model.server?.sees ?? false);
  const save = (event: Event) => {
    event.preventDefault();
    void run(async () => {
      const server = own ? { address, key, context, networkIsPrivate: isPrivate, sees } : {};
      await post("agent/model", { agent: agent.id, model: name, ...server });
      setKey("");
      refresh();
    });
  };
  return (
    <form class="stack" onSubmit={save} data-test="model">
      {own ? (
        <label>
          Model
          <input
            value={name}
            onInput={(event) => setName(event.currentTarget.value)}
            placeholder="The one the server has"
            spellcheck={false}
            data-test="model-name"
          />
        </label>
      ) : (
        <ModelName agent={agent} name={name} setName={setName} />
      )}
      {model.ownServer && (
        <label class="check">
          <input type="checkbox" checked={own} onChange={(event) => setOwn(event.currentTarget.checked)} data-test="model-own" />
          Use my own model server, such as vLLM, SGLang, LM Studio or Ollama
        </label>
      )}
      {own && (
        <>
          <label>
            Server address
            <input
              value={address}
              onInput={(event) => setAddress(event.currentTarget.value)}
              placeholder="http://my-server:8000/v1"
              spellcheck={false}
              required
              data-test="model-address"
            />
          </label>
          <label class="check">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(event) => setPrivate(event.currentTarget.checked)}
              data-test="model-private"
            />
            This address is on a private network I trust, such as my home or Tailscale.
          </label>
          <label>
            Key, if the server asks for one
            <input
              type="password"
              autocomplete="off"
              value={key}
              placeholder={model.server?.hasKey ? "Leave empty to keep the saved one" : ""}
              onInput={(event) => setKey(event.currentTarget.value)}
              data-test="model-key"
            />
          </label>
          <label>
            Context, in tokens
            <input
              type="number"
              min="65536"
              value={context}
              placeholder="Ask the server"
              onInput={(event) => setContext(event.currentTarget.value)}
            />
          </label>
          <label class="check">
            <input type="checkbox" checked={sees} onChange={(event) => setSees(event.currentTarget.checked)} />
            This model can look at pictures
          </label>
        </>
      )}
      <Problem text={error} />
      <div class="row">
        <button type="submit" disabled={busy} data-test="model-save">
          {busy ? "Checking…" : "Save model"}
        </button>
      </div>
    </form>
  );
}

type AgentChoiceProps = { state: StudioState; refresh: () => void };

/** Every supported coding agent, whether it is ready, and how to fix it when it isn't. */
export function AgentChoice({ state, refresh }: AgentChoiceProps) {
  const { busy, error, run } = useAction();
  const [checks, setChecks] = useState(0);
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
                  {!status
                    ? "Checking…"
                    : status.ready
                      ? `Ready, ${status.version}`
                      : status.version
                        ? agent.model.server
                          ? "Model not ready"
                          : "Not signed in"
                        : "Not installed"}
                </span>
              </label>
              {agent.chosen && <ModelForm key={`${agent.id} ${checks}`} agent={agent} refresh={refresh} />}
              {status?.ready && status.note && <p class="note good">{status.note}</p>}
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
              lists.clear();
              setChecks((count) => count + 1);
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

const PLACES = {
  keychain: "Secrets are kept in the system keychain.",
  file: "Secrets are kept in a file only this computer's user can read. The file is not encrypted.",
};

/** What is running, and how safe its games and keys are. */
function ThisStudio({ state }: { state: StudioState }) {
  const { build, backup } = state;
  const facts = [
    build && `Version ${build.version}`,
    build?.commit && `commit ${build.commit.replace(/^(\w{7})\w*/, "$1")}`,
    build?.installed && `installed ${when(build.installed)}`,
  ].filter(Boolean);
  return (
    <section class="stack" data-test="this-studio">
      <h3>This studio</h3>
      {facts.length > 0 && <p>{facts.join(", ")}</p>}
      <p>{PLACES[state.secretsIn]}</p>
      {backup && (
        <p class={`note ${backup.late ? "warn" : "good"}`} data-test="backup">
          {backup.at ? `Last backup: ${when(backup.at)}.` : "The games have never been backed up."}
          {backup.late && backup.at && " That is more than 36 hours ago, so a nightly backup was missed."}
        </p>
      )}
    </section>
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
      <section>
        <h3>Higgsfield</h3>
        <p>
          Higgsfield makes pictures, sprites and textures on its own computers, so you need no graphics card. Each one costs money, and
          nothing is made until you approve it. Sounds and 3D models still need WanGP, except sound effects and music once you connect
          ElevenLabs below.
        </p>
        <PicturesChoice state={state} refresh={refresh} />
        <h4>With your plan</h4>
        <HiggsfieldPlanForm state={state} refresh={refresh} />
        <h4>With an API key</h4>
        <HiggsfieldForm state={state} refresh={refresh} />
      </section>
      <section>
        <h3>ElevenLabs</h3>
        <ElevenLabsForm state={state} refresh={refresh} />
      </section>
      <MinecraftSettings state={state} refresh={refresh} />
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
      <ThisStudio state={state} />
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
          . WanGP is a separate project. Its author did not make or endorse Game Studio. Game Studio never charges for rendering. Higgsfield
          and ElevenLabs, if you connect them, charge your own accounts.
        </p>
        <p>
          Game-building guides come from{" "}
          <a href="https://github.com/gamedev-skills/awesome-gamedev-agent-skills" target="_blank" rel="noreferrer">
            awesome-gamedev-agent-skills
          </a>{" "}
          (Apache 2.0), and the ones for Minecraft mods from{" "}
          <a href="https://github.com/Jahrome907/minecraft-agent-skills" target="_blank" rel="noreferrer">
            minecraft-agent-skills
          </a>{" "}
          (MIT). Game Studio is not an official Minecraft product, and is not approved by or associated with Mojang or Microsoft.
        </p>
      </section>
    </Dialog>
  );
}
