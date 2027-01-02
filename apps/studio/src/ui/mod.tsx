import { STORES, type StoreId } from "@studio/minecraft/guide";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { fileUrl, type ProjectState, post, type StudioState } from "./api.ts";
import { Problem, useAction } from "./bits.tsx";
import { LivePlay } from "./live.tsx";

export type ModState = NonNullable<ProjectState["mod"]>;
type Props = { state: StudioState; refresh: () => void };

const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

/** Files need the studio's key, so they are fetched first and then handed to the browser as a download. */
export function Download({ path, name, children, main }: { path: string; name: string; children: string; main?: boolean }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <button
        type="button"
        class={main ? "main" : undefined}
        disabled={busy}
        onClick={() =>
          run(async () => {
            const url = await fileUrl(path, "application/octet-stream");
            const link = document.createElement("a");
            link.href = url;
            link.download = name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
          })
        }
      >
        {children}
      </button>
      <Problem text={error} />
    </>
  );
}

/** What will be downloaded, and a button that starts it. Nothing is downloaded before it is pressed. */
function Downloads({ state, refresh, children }: Props & { children?: ComponentChildren }) {
  const { minecraft } = state;
  const { busy, error, run } = useAction();
  const total = minecraft.downloads.reduce((sum, { mb }) => sum + mb, 0);
  return (
    <>
      <ul class="facts">
        {minecraft.downloads.map(({ name, from, mb }) => (
          <li key={name}>
            <span>
              {name} <small>from {from}</small>
            </span>
            <span>{mb} MB</span>
          </li>
        ))}
        <li>
          <strong>{total < 1000 ? `${total} MB` : `About ${(total / 1000).toFixed(1)} GB`} to download</strong>
          <span>{minecraft.spaceGb} GB of free space needed</span>
        </li>
      </ul>
      {children}
      {minecraft.stage ? (
        <p class="note" role="status" data-test="minecraft-stage">
          <span class="spinner" aria-hidden="true" />
          {minecraft.stage}. This takes {minecraft.ready ? "a minute or two" : "several minutes"}, and you can use the studio meanwhile.
        </p>
      ) : (
        <button
          type="button"
          class="main"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await post("minecraft/setup");
              refresh();
            })
          }
        >
          {minecraft.error ? "Try again" : "Download and set up"}
        </button>
      )}
      <Problem text={error || (minecraft.stage ? "" : minecraft.error)} />
    </>
  );
}

export function MinecraftSetup({ state, refresh }: Props) {
  const { minecraft } = state;
  if (!minecraft.supported)
    return (
      <p class="note warn" data-test="minecraft-unsupported">
        {minecraft.reason}
      </p>
    );
  if (minecraft.ready)
    return (
      <p class="note good" data-test="minecraft-ready">
        The Minecraft tools are ready, for Minecraft {minecraft.version}.
      </p>
    );
  return (
    <section class="setup" data-test="minecraft-setup">
      <h2>Set up the Minecraft tools</h2>
      <p>This happens once, on the computer the studio runs on. It downloads:</p>
      <Downloads state={state} refresh={refresh}>
        <p>
          The studio uses the game's files only to build, test and play your mods. They are Mojang's, under{" "}
          <a href="https://www.minecraft.net/en-us/eula" target="_blank" rel="noreferrer">
            Minecraft's license
          </a>
          . Read it first: the studio doesn't accept it for you. To play, you need your own copy of Minecraft: Java Edition.
        </p>
      </Downloads>
    </section>
  );
}

/** Tools from before mods could be played in the browser miss one program. */
export function PlaySetup({ state, refresh }: Props) {
  const { minecraft } = state;
  if (!minecraft.supported || !minecraft.ready || minecraft.playable) return null;
  return (
    <section class="setup" data-test="play-setup">
      <h2>Play mods in the browser</h2>
      <p>The studio can run the real game on its own computer and show it in the Play tab. For that it downloads one more program, once:</p>
      <Downloads state={state} refresh={refresh} />
      {!isSecureContext && !state.secure && (
        <p class="soft">
          To play from the computer you are at now, restart the studio afterwards. It then asks Tailscale for a certificate, so browsers
          trust its address. That puts the name of the studio's computer on a public list, but doesn't let anyone in.
        </p>
      )}
    </section>
  );
}

function Token({ store, state, refresh }: Props & { store: StoreId }) {
  const { busy, error, run } = useAction();
  const [token, setToken] = useState("");
  const { name, tokens } = STORES[store];
  const saved = state.minecraft.tokens[store];
  return (
    <form
      class="stack"
      data-test={`token-${store}`}
      onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          await post("minecraft/token", { store, token });
          setToken("");
          refresh();
        });
      }}
    >
      <label>
        {name} token
        <input
          type="password"
          autocomplete="off"
          required
          value={token}
          placeholder={saved ? "Saved. Paste a new one to replace it" : ""}
          onInput={(event) => setToken(event.currentTarget.value.trim())}
        />
      </label>
      <p>
        Make one at{" "}
        <a href={tokens} target="_blank" rel="noopener noreferrer">
          {name}
        </a>
        {store === "modrinth" ? ", with only these permissions: Read projects, Read versions and Create versions." : "."}
      </p>
      <Problem text={error} />
      <div class="row">
        <button type="submit" disabled={busy || !token}>
          {busy ? "Saving…" : "Save"}
        </button>
        {saved && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await post("minecraft/forget", { store });
                refresh();
              })
            }
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}

export function MinecraftSettings({ state, refresh }: Props) {
  return (
    <div class="stack fields" data-test="minecraft-settings">
      <MinecraftSetup state={state} refresh={refresh} />
      <PlaySetup state={state} refresh={refresh} />
      <h3>Upload to the stores</h3>
      <p>To upload mods, save a token of your own for each store. A token is never shown again, and coding agents never get it.</p>
      <Token store="modrinth" state={state} refresh={refresh} />
      <Token store="curseforge" state={state} refresh={refresh} />
      {state.minecraft.tokenNote && <p class="note warn">{state.minecraft.tokenNote}</p>}
    </div>
  );
}

/** One picture from the game, fetched with the studio's key. */
function Shot({ path, name }: { path: string; name: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let made = "";
    let gone = false;
    fileUrl(path, "image/png").then(
      (next) => {
        made = next;
        if (gone) URL.revokeObjectURL(next);
        else setUrl(next);
      },
      () => {},
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path]);
  // `0003_4_whistle_tooltip.png` was named by the test that took it.
  const said = name
    .replace(/\.png$/, "")
    .replace(/^\d+_/, "")
    .replace(/^\d+_/, "")
    .replaceAll("_", " ");
  return (
    <figure>
      {url && <img src={url} alt={`From the game: ${said}`} />}
      <figcaption>{said}</figcaption>
    </figure>
  );
}

/** The mod that passed its tests: pictures from the game, the file, and how to play it on this computer. */
function NoVersion({ state }: { state: ProjectState }) {
  return (
    <p class="blank">
      {state.work
        ? "The first version is being made and tested in the game. It takes a few minutes."
        : "There is no tested version yet. Ask for one in the chat."}
    </p>
  );
}

/** What the newest version looks like, in pictures its test took in the real game. */
export function ModPreview({ state }: { state: ProjectState }) {
  const { shown } = state.mod!;
  if (!shown) return <NoVersion state={state} />;
  return (
    <section class="page stack" data-test="mod-preview">
      <h2>Pictures from its test</h2>
      <p class="soft">Taken in the real game when version {shown.version} passed. Each change that passes brings new ones.</p>
      <div class="game-shots">
        {shown.screenshots.map((name) => (
          // The same name holds a new picture after each change.
          <Shot key={`${shown.sha512}-${name}`} path={`projects/${state.id}/mod/${encodeURIComponent(name)}`} name={name} />
        ))}
      </div>
    </section>
  );
}

export function ModPlay(props: { state: ProjectState; studio: StudioState; refresh: () => void; guide: () => void }) {
  const { state, guide } = props;
  const mod = state.mod!;
  const { shown } = mod;
  if (!shown) return <NoVersion state={state} />;
  const base = `projects/${state.id}/mod`;
  return (
    <div class="scroll" data-test="mod-play">
      <div class="page">
        <LivePlay {...props} />
        <div class="mod-file">
          <Download main path={`${base}/${encodeURIComponent(shown.name)}`} name={shown.name}>
            Download the mod
          </Download>
          <span>
            {shown.name}, {size(shown.bytes)}. Passed its tests on a server and in the real game.
          </span>
        </div>
        <section class="stack">
          <h2>Play it in your own Minecraft</h2>
          <ul class="facts" data-test="mod-needs">
            <li>
              <span>Minecraft: Java Edition</span>
              <strong>{mod.version}</strong>
            </li>
            <li>
              <span>Fabric loader</span>
              <strong>{mod.loader} or newer</strong>
            </li>
            <li>
              <span>Fabric API</span>
              <strong>{mod.fabricApi}</strong>
            </li>
          </ul>
          <h3>With the Minecraft launcher</h3>
          <ol class="steps">
            <li>
              Run the{" "}
              <a href="https://fabricmc.net/use/installer/" target="_blank" rel="noreferrer">
                Fabric installer
              </a>{" "}
              and choose Minecraft {mod.version}.
            </li>
            <li>
              Download{" "}
              <a href="https://modrinth.com/mod/fabric-api/versions" target="_blank" rel="noreferrer">
                Fabric API
              </a>{" "}
              {mod.fabricApi}.
            </li>
            <li>Put both .jar files in Minecraft's mods folder, without an older version of this mod next to them.</li>
            <li>Choose Fabric in the Minecraft launcher, and play.</li>
          </ol>
          <h3>With the CurseForge app</h3>
          <ol class="steps" data-test="curseforge-steps">
            <li>
              Create a custom profile with Minecraft {mod.version} and Fabric {mod.loader} or newer. CurseForge installs Fabric for you.
            </li>
            <li>In that profile, add Fabric API {mod.fabricApi} from CurseForge's list of mods.</li>
            <li>
              Open the profile's folder from its menu, and put this mod's .jar file in the mods folder there, without an older version next
              to it.
            </li>
            <li>Play that profile.</li>
          </ol>
          <div>
            <button type="button" onClick={guide}>
              Show me each step
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
