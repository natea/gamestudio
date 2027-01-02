import { LICENSES, STORES, type StoreId } from "@studio/minecraft/guide";
import { useState } from "preact/hooks";
import type { Upload } from "../project.ts";
import { type ProjectState, post, type StudioState } from "./api.ts";
import { Problem, useAction, when } from "./bits.tsx";
import { Download, type ModState } from "./mod.tsx";
import { Rename } from "./release.tsx";

type Made = NonNullable<ModState["release"]>;
type Result = ModState["uploads"][number];

function License({ state, refresh }: { state: ProjectState; refresh: () => void }) {
  const { busy, error, run } = useAction();
  const now = state.mod!.license ?? "";
  const [license, setLicense] = useState(now || LICENSES[0].id);
  const [holder, setHolder] = useState("");
  const [open, setOpen] = useState(!now);
  const name = (id: string) => LICENSES.find((one) => one.id === id)?.name ?? id;
  if (!open)
    return (
      <div class="row" data-test="license">
        <span>License: {name(now)}</span>
        <button type="button" onClick={() => setOpen(true)}>
          Change
        </button>
      </div>
    );
  return (
    <form
      class="stack"
      data-test="license"
      onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          await post(`projects/${state.id}/license`, { license, holder });
          refresh();
          setOpen(false);
        });
      }}
    >
      <label>
        License for players
        <select value={license} onChange={(event) => setLicense(event.currentTarget.value as typeof license)}>
          {LICENSES.map((one) => (
            <option key={one.id} value={one.id}>
              {one.name}: {one.means}
            </option>
          ))}
        </select>
      </label>
      <label>
        Your name or nickname, shown to everyone who gets the mod
        <input value={holder} maxLength={80} required onInput={(event) => setHolder(event.currentTarget.value)} />
      </label>
      <div>
        <button type="submit" disabled={busy || state.work !== null}>
          Save the license
        </button>
      </div>
      <Problem text={error} />
    </form>
  );
}

const LEFT: Record<Upload["state"], string> = { sending: "Uploading", sent: "Uploaded", refused: "Refused", unknown: "Not known" };

/** What came of the last upload to one store. */
function Uploaded({ result, name }: { result: Result; name: string }) {
  const good = result.state === "sent";
  return (
    <div class={`note ${good ? "good" : "warn"}`} data-test={`upload-${result.store}`}>
      <p>
        <strong>{LEFT[result.state]}</strong>: version {result.version} to {result.name} on {name}, {when(result.at)}.
      </p>
      {result.state === "sent" && <p>{result.review}</p>}
      {"reason" in result && <p>{result.reason}</p>}
      {"link" in result && (
        <p>
          <a href={result.link} target="_blank" rel="noopener noreferrer">
            {good ? `See it on ${name}` : `Look for it on ${name}`}
          </a>
        </p>
      )}
      {result.old && <p>That was an earlier release. The one above has not been uploaded here.</p>}
    </div>
  );
}

interface StoreProps {
  state: ProjectState;
  studio: StudioState;
  release: Made;
  refresh: () => void;
  connect: () => void;
}

interface Target {
  project: string;
  name: string;
}

/** One store: choose the project, see exactly what will be sent, and confirm it. */
function Store({ store, state, studio, release, refresh, connect }: StoreProps & { store: StoreId }) {
  const { busy, error, run } = useAction();
  const { name } = STORES[store];
  const saved = studio.stores[state.id];
  const [address, setAddress] = useState((store === "modrinth" ? saved?.modrinth : saved?.curseforge?.id) ?? "");
  const [title, setTitle] = useState(saved?.curseforge?.name ?? "");
  const [found, setFound] = useState<(Target & { status?: string; refused?: string }) | null>(null);
  const [waitForMe, setWaitForMe] = useState(true);
  const [disclosed, setDisclosed] = useState(false);
  const [again, setAgain] = useState(false);
  const base = `projects/${state.id}/store/${store}`;
  const result = state.mod!.uploads.find((one) => one.store === store);
  const last = result && !result.old ? result.state : null;
  const lost = last === "unknown";
  const change = (set: (value: string) => void) => (event: { currentTarget: HTMLInputElement }) => {
    set(event.currentTarget.value);
    setFound(null);
  };
  const look = () =>
    run(async () => {
      setDisclosed(false);
      if (store === "curseforge") return setFound({ project: address.trim(), name: title.trim() });
      const answer = await post<{ id: string; title: string; status: string; refused: string }>(`${base}/look`, { project: address });
      setFound({ project: answer.id, name: answer.title, status: answer.status, refused: answer.refused });
    });
  const send = ({ project, name: chosen }: Target) =>
    run(async () => {
      const confirm = `${store} ${project} ${chosen} ${release.full} ${release.sha512}`;
      await post(`${base}/send`, { project, name: chosen, confirm, waitForMe, disclosed, again });
      setFound(null);
      setAgain(false);
      refresh();
    });

  return (
    <section class="stack" data-test={`store-${store}`}>
      <h3>{name}</h3>
      <p>
        {store === "modrinth"
          ? "Modrinth doesn't list mods publicly when AI wrote them, and the studio's agent wrote this one. You can upload to a project you set to Unlisted: people with its link can download the mod, and search doesn't show it."
          : "CurseForge can list the mod publicly after its people approve it. Create the project there first, with a real description and pictures from the game."}
      </p>
      {result && <Uploaded result={result} name={name} />}
      {lost && (
        <div class="stack">
          {store === "modrinth" && (
            <div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await post(`${base}/find`);
                    refresh();
                  })
                }
              >
                Ask Modrinth whether it is there
              </button>
            </div>
          )}
          <label class="check">
            <input type="checkbox" checked={again} onChange={(event) => setAgain(event.currentTarget.checked)} />I looked on {name}, and the
            file is not there. Let me send it again.
          </label>
        </div>
      )}
      {!studio.minecraft.tokens[store] ? (
        <div class="row">
          <span>Save your {name} token first.</span>
          <button type="button" onClick={connect}>
            Open Settings
          </button>
        </div>
      ) : (
        last !== "sent" &&
        last !== "sending" &&
        (!lost || again) && (
          <form
            class="stack"
            onSubmit={(event) => {
              event.preventDefault();
              void look();
            }}
          >
            <label>
              {store === "modrinth" ? "Address of your Modrinth project" : "Number of your CurseForge project"}
              <input
                value={address}
                required
                placeholder={store === "modrinth" ? "modrinth.com/mod/…" : "Shown on the project's page as Project ID"}
                inputMode={store === "modrinth" ? undefined : "numeric"}
                onInput={change(setAddress)}
              />
            </label>
            {store === "curseforge" && (
              <label>
                Name of that project
                <input value={title} required maxLength={100} onInput={change(setTitle)} />
              </label>
            )}
            {!found && (
              <div>
                <button type="submit" disabled={busy || state.work !== null}>
                  {busy ? "Looking…" : "Upload…"}
                </button>
              </div>
            )}
          </form>
        )
      )}
      {found?.refused && (
        <p class="note warn" data-test="store-refused">
          {found.refused}{" "}
          <a href="https://modrinth.com/legal/rules" target="_blank" rel="noreferrer">
            Modrinth's rules
          </a>
        </p>
      )}
      {found && !found.refused && (
        <div class="note" data-test="confirm-store">
          {release.old && <Old />}
          <p>
            Upload <strong>{release.file}</strong> as version <strong>{release.full}</strong> to <strong>{found.name}</strong> on {name}?
          </p>
          <ul class="facts">
            <li>
              <span>Minecraft</span>
              <span>{state.mod!.version}, Fabric</span>
            </li>
            <li>
              <span>Needs</span>
              <span>Fabric API</span>
            </li>
            <li>
              <span>File check (SHA-512)</span>
              <code>{release.sha512.slice(0, 16)}…</code>
            </li>
            {found.status && (
              <li>
                <span>The project is now</span>
                <span>{found.status}. Search doesn't show it.</span>
              </li>
            )}
          </ul>
          {store === "modrinth" ? (
            <>
              <p>First tick these on the project's page on Modrinth, under its AI disclosures:</p>
              <ul class="bullets">
                {release.disclosures.map((one) => (
                  <li key={one.name}>
                    <strong>{one.name}.</strong> {one.why}
                  </li>
                ))}
              </ul>
              <label class="check">
                <input type="checkbox" checked={disclosed} onChange={(event) => setDisclosed(event.currentTarget.checked)} />
                They are ticked on Modrinth.
              </label>
            </>
          ) : (
            <label class="check">
              <input type="checkbox" checked={waitForMe} onChange={(event) => setWaitForMe(event.currentTarget.checked)} />
              After CurseForge approves the file, keep it hidden until I release it there.
            </label>
          )}
          <div class="row">
            <button
              type="button"
              class="main"
              disabled={busy || state.work !== null || (store === "modrinth" && !disclosed)}
              onClick={() => void send(found)}
            >
              {busy ? "Uploading…" : `Upload to ${name}`}
            </button>
            <button type="button" disabled={busy} onClick={() => setFound(null)}>
              Not yet
            </button>
          </div>
        </div>
      )}
      <Problem text={error} />
    </section>
  );
}

const Old = () => (
  <p class="note warn" data-test="release-old">
    This release is older than the mod. Make the release again before you upload it.
  </p>
);

export function ModRelease({ state, studio, refresh, connect }: Omit<StoreProps, "release">) {
  const mod = state.mod!;
  const { release } = mod;
  const { busy, error, run } = useAction();
  const [version, setVersion] = useState(mod.nextVersion || "1.0.0");
  return (
    <div class="page">
      <h2>Release</h2>
      <p>You don't need a GitHub account. The studio sends the file straight to a store, after you confirm.</p>
      <Rename state={state} refresh={refresh} />
      <License key={mod.license ?? ""} state={state} refresh={refresh} />
      <form
        class="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await post(`projects/${state.id}/release`, { version: version.trim() });
            refresh();
          });
        }}
      >
        <h3>Make the release</h3>
        <p>The finished file is tested in the game once more. CHANGELOG.md must say what is new in this version: ask for it in the chat.</p>
        <label>
          Version
          <input value={version} required onInput={(event) => setVersion(event.currentTarget.value)} />
        </label>
        <div>
          <button type="submit" class="main" data-test="release" disabled={busy || state.work !== null || !mod.shown}>
            {state.work?.kind === "release" ? "Working…" : "Make the release"}
          </button>
        </div>
        <Problem text={error || (state.work ? "" : mod.problem)} />
      </form>
      {release && (
        <section class="stack">
          <div class="note good stack" data-test="released">
            <p>
              Version <strong>{release.full}</strong>, made {when(release.made)}.
            </p>
            <div class="row">
              <Download path={`projects/${state.id}/released/${encodeURIComponent(release.file)}`} name={release.file}>
                Download the mod
              </Download>
              <Download path={`projects/${state.id}/released/CHANGELOG.md`} name="CHANGELOG.md">
                Download the changelog
              </Download>
            </div>
          </div>
          {release.old && <Old />}
          <pre>{release.changelog}</pre>
          <p>
            Put this on the mod's page: "Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft." Mods
            can't be sold. Use the pictures on the Preview tab, not AI-made ones.
          </p>
        </section>
      )}
      {release && <Store key="curseforge" store="curseforge" {...{ state, studio, release, refresh, connect }} />}
      {release && <Store key="modrinth" store="modrinth" {...{ state, studio, release, refresh, connect }} />}
    </div>
  );
}
