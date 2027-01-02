import type { AgentModel } from "@studio/agent-runner";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { post, type StudioState } from "./api.ts";
import { Problem, useAction, when } from "./bits.tsx";
import { Checklist, GUIDE, Mark, SECTIONS, type Section, serviceStanding, usedFor } from "./checklist.tsx";
import { MinecraftSettings } from "./mod.tsx";

/** A service's fields, with what to know about it beside them, or below where there is no room. */
const Service = ({ children, about }: { children: ComponentChildren; about: ComponentChildren }) => (
  <div class="service">
    <div class="stack">{children}</div>
    <div class="about">{about}</div>
  </div>
);

const Away = ({ to, children }: { to: string; children: ComponentChildren }) => (
  <a href={to} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/** Forgets a connection, after saying what that means. */
function Disconnect({ what, busy, go }: { what: string; busy: boolean; go: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" disabled={busy} onClick={() => setAsking(true)}>
        Disconnect
      </button>
    );
  return (
    <div class="sure">
      <span>{what}</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setAsking(false);
          go();
        }}
      >
        Yes, disconnect
      </button>
      <button type="button" class="quiet" onClick={() => setAsking(false)}>
        Keep it
      </button>
    </div>
  );
}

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
    <form onSubmit={save}>
      <Service
        about={
          <>
            <p>
              WanGP runs on your own computer with a graphics card, and makes the pictures, 3D models and sounds. Games can be built without
              it, with placeholder art.
            </p>
            <p>No graphics card? Higgsfield can make the pictures, and ElevenLabs the sound effects.</p>
            <p>
              <Away to={`${GUIDE}/render-host.md`}>How to install WanGP</Away>
            </p>
          </>
        }
      >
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
            <Disconnect
              what="The address and password will be forgotten."
              busy={busy}
              go={() =>
                void run(async () => {
                  await post("host/remove");
                  refresh();
                })
              }
            />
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
      </Service>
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
      data-test="higgsfield"
      onSubmit={(event) => {
        event.preventDefault();
        send("higgsfield", { key });
      }}
    >
      <Service
        about={
          <>
            <p>An API key reaches one reviewed model, Z-Image Turbo. It charges your Higgsfield API balance for each picture.</p>
            <p>
              Make a key and add to its balance at <Away to="https://open.higgsfield.ai/api-keys">open.higgsfield.ai</Away>. That balance is
              separate from a Higgsfield plan's credits.
            </p>
            <p>{PLACES[state.secretsIn]}</p>
            <p>The descriptions of your assets are sent to Higgsfield, which may train on them and on the pictures.</p>
          </>
        }
      >
        {higgsfield && <HiggsfieldStatus state={state} />}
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
        <Problem text={error} />
        <div class="row">
          <button type="submit" class="main" disabled={busy} data-test="higgsfield-save">
            {busy ? "Checking…" : higgsfield ? "Save and check" : "Connect API key"}
          </button>
          {higgsfield && <Disconnect what="The saved key will be forgotten." busy={busy} go={() => send("higgsfield/remove")} />}
        </div>
      </Service>
    </form>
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
    <div data-test="higgsfield-plan">
      <Service
        about={
          <>
            <p>
              The Higgsfield program on the studio's computer reaches the better picture models and spends your plan's credits. They follow
              the game's style and make transparent sprites themselves.
            </p>
            <p>The studio never sees that sign-in.</p>
            <p>
              The descriptions of your assets and the game's style picture are sent to Higgsfield, which may train on them and on the
              pictures.
            </p>
          </>
        }
      >
        {plan ? (
          <PlanStatus state={state} />
        ) : (
          <ol class="steps">
            <li>
              Install the program from <Away to="https://higgsfield.ai/cli">higgsfield.ai/cli</Away> on the studio's computer. You don't
              need the skills that page also offers.
            </li>
            <li>
              Run <code>higgsfield auth login</code> in a terminal there, once.
            </li>
            <li>Choose Connect.</li>
          </ol>
        )}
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
        <Problem text={error} />
        <div class="row">
          <button type="button" class="main" disabled={busy} onClick={() => send("higgsfield-plan")} data-test="plan-connect">
            {busy ? "Checking…" : plan ? "Check again" : "Connect"}
          </button>
          {plan && (
            <Disconnect
              what="The studio will stop using your plan. You stay signed in to the program."
              busy={busy}
              go={() => send("higgsfield-plan/remove")}
            />
          )}
        </div>
      </Service>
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
      data-test="elevenlabs"
      onSubmit={(event) => {
        event.preventDefault();
        send("elevenlabs", { key });
      }}
    >
      <Service
        about={
          <>
            <p>
              ElevenLabs makes sound effects, and music on a paid plan, on its own computers, so you need no graphics card for them. Voices
              and 3D models still need WanGP.
            </p>
            <h4>What it costs</h4>
            <p>Each sound or track costs credits from your own ElevenLabs plan, and none is made until you approve it.</p>
            <h4>What is sent</h4>
            <p>The descriptions of your sounds and music are sent to ElevenLabs.</p>
            <h4>What you may use the sounds for</h4>
            <p>
              The sounds may be used only inside a game, not shared as standalone files or as a sound library. A game you sell needs a paid
              ElevenLabs plan. The free plan is only for games set to "Never sell it". See{" "}
              <Away to="https://elevenlabs.io/creative-terms">ElevenLabs' terms for sound effects</Away>.
            </p>
            <h4>What you may use the music for</h4>
            <p>
              Music needs a paid ElevenLabs plan. Tracks may be used only inside a game, not shared as standalone tracks or as a music
              library. A game that earns money may use them only while the game has earned under US$500,000 and all your games together
              under US$1,000,000 a year. Above that, it needs ElevenLabs' Enterprise Music plan. See{" "}
              <Away to="https://elevenlabs.io/music-terms">ElevenLabs' terms for music</Away>.
            </p>
          </>
        }
      >
        {elevenlabs && <ElevenLabsStatus state={state} />}
        {elevenlabs?.health?.ready && !elevenlabs.health.music && (
          <p class="hint" data-test="music-needs">
            Music can't be made at ElevenLabs with this key: it needs a paid plan. Music stays with WanGP.
          </p>
        )}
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
        <p class="hint">
          Make a key at <Away to="https://elevenlabs.io/app/developers/api-keys">elevenlabs.io</Away>. If you limit what the key may do,
          turn on Restrict Key and give it access to Sound Effects and User, and to Music if your plan has it. Checking the key spends no
          credits. {PLACES[state.secretsIn]}
        </p>
        <Problem text={error} />
        <div class="row">
          <button type="submit" class="main" disabled={busy} data-test="elevenlabs-save">
            {busy ? "Checking…" : elevenlabs ? "Save and check" : "Connect"}
          </button>
          {elevenlabs && (
            <Disconnect
              what="The saved key will be forgotten, and sounds and music go back to WanGP."
              busy={busy}
              go={() => send("elevenlabs/remove")}
            />
          )}
        </div>
      </Service>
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
        <p class="hint">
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
      {other && <p class="hint">{agent.model.hint}</p>}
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

/** A reason from an agent, with its web address as a link. */
const Linked = ({ text }: { text: string }) => (
  <>
    {text.split(/(https:\/\/[^\s]*[^\s.,])/).map((part, at) =>
      at % 2 ? (
        <Away key={part} to={part}>
          {part}
        </Away>
      ) : (
        part
      ),
    )}
  </>
);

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
  // The ones that can be used come first.
  const agents = state.agents.toSorted((a, b) => Number(b.status?.ready === true) - Number(a.status?.ready === true));
  return (
    <div data-test="agents">
      <Service
        about={
          <>
            <p>The chosen agent builds and changes every game, on your own account, and runs commands in the game's folder.</p>
            <p>You need only one. Claude Code is the one Game Studio is tested with most.</p>
            <p>Switching starts a new conversation for each game. Earlier versions stay in History.</p>
            <p>
              <Away to={`${GUIDE}/coding-agents.md`}>How to install and sign in to each one</Away>
            </p>
          </>
        }
      >
        <ul class="agents">
          {agents.map((agent) => {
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
                {status?.ready && status.note && <p class="hint">{status.note}</p>}
                {status && !status.ready && (
                  <p class="hint">
                    <Linked text={status.reason.split(" Game Studio can also use")[0]!} />
                  </p>
                )}
                {status?.ready && agent.old && (
                  <p class="note warn">This version is older than the one Game Studio was tested with. Update it if a request fails.</p>
                )}
              </li>
            );
          })}
        </ul>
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
      </Service>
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
    <div class="stack" data-test="this-studio">
      {facts.length > 0 && <p>{facts.join(", ")}</p>}
      <p>{PLACES[state.secretsIn]}</p>
      {backup && (
        <p class={`note ${backup.late ? "warn" : "good"}`} data-test="backup">
          {backup.at ? `Last backup: ${when(backup.at)}.` : "The games have never been backed up."}
          {backup.late && backup.at && " That is more than 36 hours ago, so a nightly backup was missed."}
          {backup.late && (
            <>
              {" "}
              <Away to={`${GUIDE}/run-as-a-service.md#back-up-the-games`}>How to back them up</Away>
            </>
          )}
        </p>
      )}
      <p>
        Games are saved in <code>{state.folder}</code>
      </p>
    </div>
  );
}

/** The two ways to pay Higgsfield, one at a time. */
function Higgsfield({ state, refresh }: { state: StudioState; refresh: () => void }) {
  const [way, setWay] = useState<"plan" | "key">(
    state.pictures === "higgsfield" || (state.higgsfield && !state.higgsfieldPlan) ? "key" : "plan",
  );
  const ways = [
    ["plan", "With your plan", state.higgsfieldPlan],
    ["key", "With an API key", state.higgsfield],
  ] as const;
  return (
    <div class="stack">
      <p class="lead">
        Higgsfield makes pictures, sprites and textures on its own computers, so you need no graphics card. Each one costs money, and
        nothing is made until you approve it.
      </p>
      <fieldset class="ways">
        <legend>How do you pay Higgsfield?</legend>
        {ways.map(([id, name, found]) => (
          <label key={id}>
            <input type="radio" name="higgsfield-way" checked={way === id} onChange={() => setWay(id)} data-test={`way-${id}`} />
            {name}
            {found && (
              <span class={found.health?.ready === false ? "warn-text" : ""}>
                {found.health?.ready === false ? "Not working" : "Connected"}
              </span>
            )}
          </label>
        ))}
      </fieldset>
      <div hidden={way !== "plan"}>
        <HiggsfieldPlanForm state={state} refresh={refresh} />
      </div>
      <div hidden={way !== "key"}>
        <HiggsfieldForm state={state} refresh={refresh} />
      </div>
    </div>
  );
}

/** When the studio asks, and how hard it tries. Each of these is saved as it is changed. */
function Making({ state, refresh }: { state: StudioState; refresh: () => void }) {
  const { error, run } = useAction();
  const [saved, setSaved] = useState(false);
  const save = (change: Partial<StudioState["limits"]>) => {
    setSaved(false);
    void run(async () => {
      await post("limits", { ...state.limits, ...change });
      setSaved(true);
      refresh();
    });
  };
  const { limits } = state;
  return (
    <div class="stack fields">
      <label class="check">
        <input
          type="checkbox"
          data-test="ask-before-making"
          checked={limits.askBeforeMaking}
          onChange={(event) => save({ askBeforeMaking: event.currentTarget.checked })}
        />
        <span>
          Ask before making art and sound
          <small>
            When this is off, WanGP makes a game's new assets as soon as each change is ready. Services that cost money always ask first.
          </small>
        </span>
      </label>
      <label>
        Tries to fix a game that fails its test
        <input
          type="number"
          min="0"
          max="10"
          value={limits.repairs}
          onChange={(event) => save({ repairs: Number(event.currentTarget.value) })}
        />
      </label>
      <label>
        Longest time for each request, in minutes
        <input
          type="number"
          min="1"
          max="240"
          value={limits.minutes}
          onChange={(event) => save({ minutes: Number(event.currentTarget.value) })}
        />
      </label>
      <Problem text={error} />
      <p class="hint" role="status">
        {saved ? "Saved." : "Changes here are saved as you make them."}
      </p>
    </div>
  );
}

const About = () => (
  <div class="stack prose">
    <p>
      Game Studio builds games with a coding agent on your computer (Claude Code, Codex, OpenCode, Gemini CLI or Grok Build), using your own
      account. It is open source under the Apache 2.0 license.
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
      . WanGP is a separate project. Its author did not make or endorse Game Studio. Game Studio never charges for rendering. Higgsfield and
      ElevenLabs, if you connect them, charge your own accounts.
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
  </div>
);

/** The whole page: what the studio can do at the top, and one service or group of settings at a time below. */
export function Settings({
  state,
  refresh,
  section,
  show,
}: {
  state: StudioState;
  refresh: () => void;
  section: Section;
  show: (section: Section) => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);
  const go = (next: Section) => {
    show(next);
    // After the page shows it. On a phone the service is below the lists.
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: "nearest" });
      const top = panel.current?.getBoundingClientRect().top ?? 0;
      if (top > innerHeight * 0.6) panel.current?.scrollIntoView({ block: "start" });
    });
  };
  const bodies: Record<Section, ComponentChildren> = {
    agent: <AgentChoice state={state} refresh={refresh} />,
    wangp: <HostForm state={state} refresh={refresh} />,
    higgsfield: <Higgsfield state={state} refresh={refresh} />,
    elevenlabs: <ElevenLabsForm state={state} refresh={refresh} />,
    minecraft: <MinecraftSettings state={state} refresh={refresh} />,
    making: <Making state={state} refresh={refresh} />,
    studio: <ThisStudio state={state} />,
    about: <About />,
  };
  return (
    <main class="settings">
      <h1 ref={title} tabIndex={-1}>
        Settings
      </h1>
      <Checklist state={state} refresh={refresh} show={go} />
      <div class="sections">
        <nav aria-label="Settings">
          {SECTIONS.map(([id, name]) => {
            const standing = serviceStanding(state, id);
            return (
              <button
                key={id}
                type="button"
                aria-current={section === id ? "true" : undefined}
                onClick={() => go(id)}
                data-test={`section-${id}`}
              >
                {standing && <Mark standing={standing} />}
                <span>
                  {name}
                  {standing && <small>{usedFor(state, id)}</small>}
                </span>
              </button>
            );
          })}
        </nav>
        {/* All stay on the page, so that what was typed in one is kept while another is open. */}
        {SECTIONS.map(([id, name]) => (
          <section key={id} hidden={section !== id} aria-labelledby={`title-${id}`}>
            <h2 id={`title-${id}`} ref={section === id ? panel : undefined} tabIndex={-1}>
              {name}
            </h2>
            {bodies[id]}
          </section>
        ))}
      </div>
    </main>
  );
}
