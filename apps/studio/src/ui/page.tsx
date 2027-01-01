import { useEffect, useRef, useState } from "preact/hooks";
import { fileUrl, type ProjectState, post, upload } from "./api.ts";
import { Problem, useAction } from "./bits.tsx";
import { Markdown } from "./markdown.tsx";

type Page = ProjectState["page"];
const GENRES = [
  "Action",
  "Adventure",
  "Card Game",
  "Educational",
  "Fighting",
  "Interactive Fiction",
  "Platformer",
  "Puzzle",
  "Racing",
  "Rhythm",
  "Role Playing",
  "Shooter",
  "Simulation",
  "Sports",
  "Strategy",
  "Survival",
  "Visual Novel",
  "Other",
];
const NAMES: Record<string, string> = { short: "Short text", description: "Description", genre: "Genre", tags: "Tags" };

const formOf = (page: Page) => ({
  short: page.text.short,
  description: page.text.description,
  genre: page.text.genre,
  tags: page.text.tags.join(", "),
  width: String(page.size.width),
  height: String(page.size.height),
  textByAi: page.textByAi,
});

function Shot({ project, picture }: { project: string; picture: Page["pictures"][number] }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let made = "";
    let gone = false;
    fileUrl(`projects/${project}/picture/${picture.id}`, picture.id.endsWith(".png") ? "image/png" : "image/jpeg").then(
      (found) => {
        if (gone) return URL.revokeObjectURL(found);
        made = found;
        setUrl(found);
      },
      () => {},
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [project, picture.id, picture.hash]);
  return url ? <img src={url} alt={picture.name} /> : <span class="empty">Loading…</span>;
}

/** Everything a game's itch.io page needs. It is only saved there after the user has seen what changes. */
export function GamePage({
  state,
  target,
  setTarget,
  signedIn,
  canOpen,
  refresh,
}: {
  state: ProjectState;
  target: string;
  setTarget: (target: string) => void;
  signedIn: boolean;
  /** Whether the studio's computer can show the itch.io window. */
  canOpen: boolean;
  refresh: () => void;
}) {
  const { page } = state;
  const { busy, error, run } = useAction();
  const base = `projects/${state.id}/page`;
  const saved = formOf(page);
  const [form, setForm] = useState(saved);
  const key = JSON.stringify(saved);
  const last = useRef(key);
  const dirty = JSON.stringify(form) !== key;
  useEffect(() => {
    // New text from the studio replaces what is shown, unless the user is in the middle of a change.
    if (JSON.stringify(form) === last.current) setForm(JSON.parse(key));
    last.current = key;
  }, [key]);
  const set = (changes: Partial<typeof form>) => setForm({ ...form, ...changes });
  const act = (action: string, body: object = {}) =>
    run(async () => {
      await post(`${base}/${action}`, body);
      refresh();
    });
  const store = () =>
    post(`${base}/edit`, { ...form, textByAi: form.textByAi ?? undefined, tags: form.tags.split(",").filter((tag) => tag.trim()) });
  const using = busy || state.work?.kind === "page";
  const stopped = busy || state.work !== null;
  const shots = page.pictures.filter((picture) => picture.from !== "cover");
  const cover = page.pictures.find((picture) => picture.id === page.cover);
  const choose = (id: string) =>
    act("edit", { shots: page.shots.includes(id) ? page.shots.filter((one) => one !== id) : [...page.shots, id] });
  const earlier = (id: string) => {
    const order = [...page.shots];
    const at = order.indexOf(id);
    [order[at - 1], order[at]] = [order[at]!, order[at - 1]!];
    void act("edit", { shots: order });
  };
  const own = (event: Event, asCover: boolean) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    void run(async () => {
      await upload(`projects/${state.id}/picture?${new URLSearchParams({ name: file.name, ...(asCover ? { cover: "yes" } : {}) })}`, file);
      refresh();
    });
    input.value = "";
  };
  const written = page.text.short !== "" || page.text.description !== "";
  return (
    <section class="stack game-page" data-test="game-page">
      <h3>Game page</h3>
      <p>The text and pictures players see on itch.io. Nothing changes there until you have compared and confirmed.</p>
      <div class="row">
        <button type="button" class={written ? "" : "main"} disabled={stopped} onClick={() => act("write")}>
          {written ? "Write it again" : "Write the page"}
        </button>
        <span>Your coding agent writes the text and sets up scenes for the pictures. You can change all of it.</span>
      </div>
      {Object.entries(page.offered).map(([field, draft]) => (
        <div key={field} class="note" data-test="offer">
          <p>
            <strong>New draft: {NAMES[field]}.</strong> You changed this yourself, so your words are still in use.
          </p>
          <p class="words">{Array.isArray(draft) ? draft.join(", ") : draft}</p>
          <div class="row">
            <button type="button" disabled={using} onClick={() => act("offer", { field, use: true })}>
              Use the new draft
            </button>
            <button type="button" disabled={using} onClick={() => act("offer", { field, use: false })}>
              Keep mine
            </button>
          </div>
        </div>
      ))}
      <form
        class="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await store();
            refresh();
          });
        }}
      >
        <label>
          Short text
          <input name="short" value={form.short} maxLength={120} onInput={(event) => set({ short: event.currentTarget.value })} />
        </label>
        <label>
          Description
          <textarea
            name="description"
            rows={12}
            value={form.description}
            onInput={(event) => set({ description: event.currentTarget.value })}
          />
        </label>
        <details>
          <summary>Show how the description will look</summary>
          <div class="words preview">
            <Markdown text={form.description} />
          </div>
        </details>
        <div class="fields">
          <label>
            Genre
            <select name="genre" value={form.genre} onChange={(event) => set({ genre: event.currentTarget.value })}>
              <option value="">Choose…</option>
              {GENRES.map((genre) => (
                <option key={genre}>{genre}</option>
              ))}
            </select>
          </label>
          <label>
            Tags
            <input
              name="tags"
              placeholder="puzzle, first-person"
              value={form.tags}
              onInput={(event) => set({ tags: event.currentTarget.value })}
            />
          </label>
          <label>
            Player width
            <input name="width" type="number" value={form.width} onInput={(event) => set({ width: event.currentTarget.value })} />
          </label>
          <label>
            Player height
            <input name="height" type="number" value={form.height} onInput={(event) => set({ height: event.currentTarget.value })} />
          </label>
        </div>
        <label>
          Were the words in the game and on this page written with AI?
          <select
            name="textByAi"
            value={form.textByAi === null ? "" : form.textByAi ? "yes" : "no"}
            onChange={(event) => set({ textByAi: event.currentTarget.value === "" ? null : event.currentTarget.value === "yes" })}
          >
            <option value="" disabled>
              Choose…
            </option>
            <option value="yes">Yes, at least some of them</option>
            <option value="no">No, I wrote them all</option>
          </select>
        </label>
        {dirty && (
          <div class="row">
            <button type="submit" disabled={using}>
              Save these words
            </button>
            <button type="button" class="quiet" onClick={() => setForm(saved)}>
              Undo my changes
            </button>
          </div>
        )}
      </form>
      <h4>Pictures</h4>
      <div class="row">
        <button type="button" disabled={stopped} onClick={() => act("pictures")}>
          {shots.length ? "Take them again" : "Take pictures"}
        </button>
        <label class="file">
          Add your own screenshot
          <input type="file" accept="image/png,image/jpeg" disabled={using} onChange={(event) => own(event, false)} />
        </label>
        <label class="file">
          Use your own cover
          <input type="file" accept="image/png,image/jpeg" disabled={using} onChange={(event) => own(event, true)} />
        </label>
      </div>
      {(cover || shots.length > 0) && (
        <ul class="shots" data-test="shots">
          {cover && (
            <li class="chosen">
              <Shot project={state.id} picture={cover} />
              <strong>Cover</strong>
            </li>
          )}
          {shots.map((picture) => {
            const place = page.shots.indexOf(picture.id);
            return (
              <li key={picture.id} class={place >= 0 ? "chosen" : ""}>
                <Shot project={state.id} picture={picture} />
                <label class="check">
                  <input type="checkbox" checked={place >= 0} disabled={using} onChange={() => choose(picture.id)} />
                  {place >= 0 ? `${place + 1}. ` : ""}
                  {picture.name}
                </label>
                <div class="row">
                  {place > 0 && (
                    <button type="button" class="quiet" disabled={using} onClick={() => earlier(picture.id)}>
                      Earlier
                    </button>
                  )}
                  {page.coverFrom !== picture.id && (
                    <button type="button" class="quiet" disabled={stopped} onClick={() => act("cover", { picture: picture.id })}>
                      Make the cover
                    </button>
                  )}
                  {picture.from === "user" && (
                    <button type="button" class="quiet" disabled={using} onClick={() => act("remove", { picture: picture.id })}>
                      Remove
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <h4>Update the page on itch.io</h4>
      {canOpen ? (
        <>
          <p>
            A separate browser window opens on itch.io. The first time, sign in there yourself. The studio never sees your password. Price,
            visibility and publishing stay as they are.
          </p>
          <label>
            itch.io project
            <input
              name="page-target"
              value={target}
              placeholder="username/game"
              onInput={(event) => setTarget(event.currentTarget.value.trim())}
            />
          </label>
          {written && !dirty && page.problems.length > 0 && (
            <ul class="note warn" data-test="page-problems">
              {page.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          {!page.compared && (
            <div class="row">
              <button
                type="button"
                class="main"
                disabled={stopped || !target || (!dirty && page.problems.length > 0)}
                onClick={() =>
                  run(async () => {
                    if (dirty) await store();
                    await post(`${base}/compare`, { target });
                    refresh();
                  })
                }
              >
                Update the page…
              </button>
              {signedIn && (
                <button
                  type="button"
                  class="quiet"
                  disabled={stopped}
                  onClick={() =>
                    run(async () => {
                      await post("itch/sign-out");
                      refresh();
                    })
                  }
                >
                  Sign out of itch.io
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <div class="stack" data-test="no-window">
          <p class="note">
            The studio runs on a computer without a screen, so it can't open itch.io to fill in the page. Fill it in from your own computer
            instead, with the text and pictures below.
          </p>
          <ByHand page={page} open={() => post(`${base}/by-hand`)} />
        </div>
      )}
      {state.work?.kind === "page" && (
        <p class="note" role="status">
          {state.work.stage}…
        </p>
      )}
      <Problem text={error} />
      {page.problem && (
        <div class="stack" data-test="page-problem">
          <Problem text={page.problem} />
          <ByHand page={page} open={() => post(`${base}/by-hand`)} />
        </div>
      )}
      {page.compared && <Confirm key={page.compared.seen} state={state} busy={stopped} act={act} />}
      {page.result && <Result page={page} result={page.result} />}
    </section>
  );
}

/** When the form can't be filled in, the same text and pictures are ready to use by hand. */
function ByHand({ page, open }: { page: Page; open: () => Promise<unknown> }) {
  return (
    <details onToggle={(event) => event.currentTarget.open && void open().catch(() => {})}>
      <summary>Fill it in by hand instead</summary>
      <p>
        The pictures and <code>description.html</code> are in <code>{page.folder}</code>
      </p>
      <p>Short text, then the description as HTML for the source view of itch.io's editor:</p>
      <pre>{page.text.short}</pre>
      <pre>{page.html}</pre>
    </details>
  );
}

function Confirm({ state, busy, act }: { state: ProjectState; busy: boolean; act: (action: string, body?: object) => Promise<boolean> }) {
  const compared = state.page.compared!;
  // What someone wrote on itch.io stays unless the user chooses to replace it.
  const [chosen, setChosen] = useState<string[]>(compared.changes.filter((change) => !change.edited).map((change) => change.field));
  const visibility = compared.visibility === "published" ? "public, so players see the changes right away" : "not public";
  if (!compared.changes.length)
    return (
      <div class="note good" data-test="compare">
        <p>
          <strong>{compared.target}</strong> already has all of this.
        </p>
        <button type="button" onClick={() => act("dismiss")}>
          Close
        </button>
      </div>
    );
  return (
    <div class="note stack" data-test="compare">
      <p>
        Change these on <strong>{compared.target}</strong>? The page is {visibility}. Untick anything you want to keep as it is there.
      </p>
      <ul class="changes">
        {compared.changes.map((change) => (
          <li key={change.field}>
            <label class="check">
              <input
                type="checkbox"
                checked={chosen.includes(change.field)}
                disabled={busy}
                onChange={(event) =>
                  setChosen(event.currentTarget.checked ? [...chosen, change.field] : chosen.filter((field) => field !== change.field))
                }
              />
              <strong>{change.label}</strong>
            </label>
            {change.edited && (
              <p class="edited">itch.io has something here that didn't come from the studio, so it is kept unless you tick this.</p>
            )}
            <div class="sides">
              <div>
                <span>Now</span>
                <p class="words">{change.now || "Empty"}</p>
              </div>
              <div>
                <span>New</span>
                <p class="words">{change.next || "Empty"}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <div class="row">
        <button
          type="button"
          class="main"
          disabled={busy || !chosen.length}
          onClick={() => act("save", { confirm: compared.target, seen: compared.seen, fields: chosen })}
        >
          Save to {compared.target}
        </button>
        <button type="button" disabled={busy} onClick={() => act("dismiss")}>
          Not yet
        </button>
      </div>
    </div>
  );
}

function Result({ page, result }: { page: Page; result: NonNullable<Page["result"]> }) {
  const [user, game] = result.target.split("/");
  return (
    <div class="stack" data-test="page-result">
      {result.saved.length > 0 && (
        <p class="note good">
          Saved and checked on{" "}
          <a href={`https://itch.io/game/edit/${result.id}`} target="_blank" rel="noopener noreferrer">
            {result.target}
          </a>
          .{" "}
          {result.visibility === "published"
            ? "The page is public."
            : "The page is still not public. Publish it on itch.io when you're ready."}
        </p>
      )}
      {result.missed.length > 0 && (
        <ul class="note warn">
          {result.missed.map((one) => (
            <li key={one}>{one}</li>
          ))}
        </ul>
      )}
      {result.saved.includes("screenshots") && (
        <p>
          itch.io's standard theme hides screenshots on browser games. To show them, open{" "}
          <a href={`https://${user}.itch.io/${game}`} target="_blank" rel="noopener noreferrer">
            the page
          </a>{" "}
          and look for screenshots under Edit theme.
        </p>
      )}
      {result.missed.length > 0 && <p>You can fill in the rest by hand. The pictures are in {page.folder}.</p>}
    </div>
  );
}
