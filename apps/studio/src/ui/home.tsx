import { useState } from "preact/hooks";
import { post, type StudioState } from "./api.ts";
import { Problem, useAction, when } from "./bits.tsx";
import { HostForm } from "./setup.tsx";

export function Home({ state, refresh, open }: { state: StudioState; refresh: () => void; open: (id: string) => void }) {
  const { busy, error, run } = useAction();
  const recheck = useAction();
  const [description, setDescription] = useState("");
  const [engine, setEngine] = useState("");
  const [intent, setIntent] = useState("commercial");
  const { agent } = state;
  const ready = agent?.ready === true && state.browser;
  const create = (event: Event) => {
    event.preventDefault();
    void run(async () => {
      const { id } = await post<{ id: string }>("projects", { description, engine, intent });
      refresh();
      open(id);
    });
  };
  return (
    <main class="home">
      {agent && !ready && (
        <section class="setup" data-test="needs-setup">
          <h2>One thing to install first</h2>
          {!agent.ready && <p>{agent.reason}</p>}
          {!state.browser && <p>Chrome, Edge or Chromium is needed to play and test games. Install one of them.</p>}
          <button
            type="button"
            disabled={recheck.busy}
            onClick={() =>
              recheck.run(async () => {
                await post("agent");
                refresh();
              })
            }
          >
            {recheck.busy ? "Checking…" : "Check again"}
          </button>
        </section>
      )}
      <form class="new" onSubmit={create}>
        <h1>
          <label for="description">What game do you want to make?</label>
        </h1>
        <textarea
          id="description"
          rows={4}
          value={description}
          onInput={(event) => setDescription(event.currentTarget.value)}
          placeholder="A fox collects glowing berries in a dark forest, and has to stay out of the owl's sight."
          required
        />
        <div class="choices">
          <label>
            Look
            <select value={engine} onChange={(event) => setEngine(event.currentTarget.value)}>
              <option value="">Decide from the description</option>
              <option value="phaser">2D, with Phaser</option>
              <option value="three">3D, with three.js</option>
            </select>
          </label>
          <label>
            Plan
            <select value={intent} onChange={(event) => setIntent(event.currentTarget.value)}>
              <option value="commercial">Sell it</option>
              <option value="non-commercial">Never sell it</option>
            </select>
          </label>
          <button type="submit" class="main" disabled={busy || !ready}>
            {busy ? "Starting…" : "Make the game"}
          </button>
        </div>
        <Problem text={error} />
      </form>
      {!state.host && !state.hostSkipped && (
        <section class="setup" data-test="host-setup">
          <h2>Connect WanGP for art and sound</h2>
          <HostForm state={state} refresh={refresh} />
        </section>
      )}
      {state.projects.length > 0 && (
        <section>
          <h2>Your games</h2>
          <ul class="games">
            {state.projects
              .toSorted((a, b) => b.created.localeCompare(a.created))
              .map((project) => (
                <li key={project.id}>
                  <button type="button" onClick={() => open(project.id)}>
                    <strong>{project.name}</strong>
                    <span>
                      {project.dimension}, started {when(project.created)}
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
