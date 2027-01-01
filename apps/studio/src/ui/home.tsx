import { useState } from "preact/hooks";
import { post, type StudioState } from "./api.ts";
import { Problem, useAction, when } from "./bits.tsx";
import { Guide } from "./guide.tsx";
import { MinecraftSetup } from "./mod.tsx";
import { AgentChoice, HostForm } from "./setup.tsx";
import { Speak, spoken } from "./speak.tsx";

export function Home({ state, refresh, open }: { state: StudioState; refresh: () => void; open: (id: string) => void }) {
  const { busy, error, run } = useAction();
  const [description, setDescription] = useState("");
  const [look, setLook] = useState("");
  const [intent, setIntent] = useState("commercial");
  const { agent } = state;
  // The studio found out from the description that a mod is wanted, and its tools are missing.
  const [needsTools, setNeedsTools] = useState(false);
  const [guide, setGuide] = useState(false);
  const isMod = look === "minecraft";
  const ready = agent?.ready === true && (isMod ? state.minecraft.ready : state.browser);
  const create = (event: Event) => {
    event.preventDefault();
    void run(async () => {
      const { id, needs } = await post<{ id?: string; needs?: string }>(
        "projects",
        isMod ? { description, kind: "minecraft" } : { description, engine: look, kind: look && "web", intent },
      );
      setNeedsTools(needs !== undefined);
      refresh();
      if (id) open(id);
    });
  };
  return (
    <main class="home">
      {agent && !(agent.ready && state.browser) && (
        <section class="setup" data-test="needs-setup">
          <h2>{agent.ready ? "One thing to install first" : "Choose a coding agent"}</h2>
          {!agent.ready && (
            <>
              <p>
                A coding agent on your computer builds the games, with your own account. Install and sign in to one of these, then choose
                it.
              </p>
              <AgentChoice state={state} refresh={refresh} />
            </>
          )}
          {!state.browser && <p>Chrome, Edge or Chromium is needed to play and test games. Install one of them.</p>}
        </section>
      )}
      <form class="new" onSubmit={create}>
        <h1>
          <label for="description">What do you want to make?</label>
        </h1>
        <textarea
          id="description"
          rows={4}
          value={description}
          onInput={(event) => setDescription(event.currentTarget.value)}
          placeholder="A fox collects glowing berries in a dark forest, and has to stay out of the owl's sight."
          required
        />
        {state.speech && (
          <div class="row">
            <Speak state={state} add={(words) => setDescription(spoken(words))} />
          </div>
        )}
        <div class="choices">
          <label>
            Kind
            <select
              value={look}
              data-test="kind"
              onChange={(event) => {
                setLook(event.currentTarget.value);
                setNeedsTools(false);
              }}
            >
              <option value="">Decide from the description</option>
              <option value="phaser">2D game, with Phaser</option>
              <option value="three">3D game, with three.js</option>
              <option value="minecraft">Minecraft mod, with Fabric</option>
            </select>
          </label>
          {/* Minecraft's license doesn't allow selling mods, so there is nothing to choose. */}
          {!isMod && (
            <label>
              Plan
              <select value={intent} onChange={(event) => setIntent(event.currentTarget.value)}>
                <option value="commercial">Sell it</option>
                <option value="non-commercial">Never sell it</option>
              </select>
            </label>
          )}
          <button type="submit" class="main" disabled={busy || !ready}>
            {busy ? "Starting…" : isMod ? "Make the mod" : "Make the game"}
          </button>
        </div>
        <Problem text={error} />
        <p>
          New to Minecraft mods?{" "}
          <button type="button" class="link" onClick={() => setGuide(true)} data-test="open-guide">
            Open the guide
          </button>
        </p>
      </form>
      {(isMod || needsTools) && <MinecraftSetup state={state} refresh={refresh} />}
      {guide && (
        <Guide
          inMod={false}
          close={() => setGuide(false)}
          use={(example) => {
            setDescription(example);
            setLook("minecraft");
          }}
        />
      )}
      {!state.host && !state.hostSkipped && (
        <section class="setup" data-test="host-setup">
          <h2>Connect WanGP for art and sound</h2>
          <HostForm state={state} refresh={refresh} />
        </section>
      )}
      {state.projects.length > 0 && (
        <section>
          <h2>Your games and mods</h2>
          <ul class="games">
            {state.projects
              .toSorted((a, b) => b.created.localeCompare(a.created))
              .map((project) => (
                <li key={project.id}>
                  <button type="button" onClick={() => open(project.id)}>
                    <strong>{project.name}</strong>
                    <span>
                      {project.what}, started {when(project.created)}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}
    </main>
  );
}
