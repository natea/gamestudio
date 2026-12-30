/**
 * A stand-in for itch.io's dashboard and edit page. The field names, labels and habits are the ones recorded on 2026-12-17 and 18
 * from three real edit pages: a genre menu that ignores a value set directly, a player size that puts the old value back, tags that
 * are dropped without a word, and AI boxes that only appear after "yes".
 */
export interface FakeGame {
  title: string;
  slug: string;
  short: string;
  description: string;
  genre: string;
  tags: string[];
  width: string;
  height: string;
  ai: "" | "yes" | "no";
  kinds: string[];
  note: string;
  cover: string;
  screenshots: string[];
  price: string;
  published: string;
}

const html = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

export function fakeItch(changes: Partial<FakeGame> = {}) {
  const game: FakeGame = {
    title: "My first title",
    slug: "fox",
    short: "",
    description: "",
    genre: "none",
    tags: [],
    width: "640",
    height: "360",
    ai: "",
    kinds: [],
    note: "",
    cover: "",
    screenshots: [],
    price: "$0.00",
    published: "draft",
    ...changes,
  };
  const habits = {
    signedIn: false,
    drops: [] as string[],
    /** Take this text out of the page, to stand for a changed form. */
    remove: "",
    /** What a save also does, to stand for something going wrong. */
    onSave: (_game: FakeGame) => {},
  };
  const seen = { saves: 0, uploads: [] as string[], passwords: 0 };
  let picture = 100;
  const radio = (name: string, value: string, now: string) =>
    `<label><input type="radio" name="${name}" value="${value}" ${now === value ? "checked" : ""}> ${value}</label>`;
  const form = () => `<!doctype html><title>Edit project - itch.io</title>
<a href="https://me.itch.io">me</a>
<form id="edit">
<input type="hidden" name="csrf_token" value="x">
<input name="game[title]" value="${html(game.title)}"><input name="game[slug]" value="${html(game.slug)}">
<input name="game[short_text]" value="${html(game.short)}">
<input type="hidden" name="game[payment_mode]" value="free"><input type="hidden" name="game[min_price]" value="${html(game.price)}">
<input name="game[suggested_price]" value="$2.00">
<input name="embed[width]" value="${game.width}"><input name="embed[height]" value="${game.height}">
<div class="redactor-box"><div class="redactor-layer" contenteditable>${game.description}</div>
<textarea name="game[description]" class="game_description_input">${html(game.description)}</textarea></div>
<div class="redactor-box"><div class="redactor-layer" contenteditable></div><textarea name="game[instructions]"></textarea></div>
<div class="select_input"><input type="hidden" name="game[genre]" value="${game.genre.toLowerCase()}">
<input id="game_genre_input" role="combobox" aria-controls="genres" value="${game.genre === "none" ? "No genre" : game.genre}"><div id="genres"></div></div>
<input name="game[tags]" value="${game.tags.join(",")}">
${radio("ai_disclosure[ai_generated]", "yes", game.ai)}${radio("ai_disclosure[ai_generated]", "no", game.ai)}<div id="ai"></div>
${["draft", "restricted", "published"].map((value) => radio("game[published]", value, game.published)).join("")}
<input type="hidden" name="game[cover_image_id]" value="${game.cover}">
<button type="button" id="cover">Upload Cover Image</button>
<div id="shots">${game.screenshots.map((id, at) => `<input type="hidden" name="screenshot[${id}][position]" value="${at}">`).join("")}</div>
<button type="button" id="add">Add screenshots</button>
<button type="submit">Save</button>
</form>
<script>
const one = (name) => document.querySelector('[name="' + name + '"]');
const genres = ["No genre", "Action", "Platformer", "Puzzle", "Strategy"];
const box = document.getElementById("game_genre_input"), list = document.getElementById("genres");
box.addEventListener("keydown", () => { list.innerHTML = genres.filter((g) => g.toLowerCase().startsWith(box.value.toLowerCase())).map((g) => "<div role=option>" + g + "</div>").join(""); });
list.addEventListener("mousedown", (event) => { one("game[genre]").value = event.target.textContent.toLowerCase(); box.value = event.target.textContent; list.innerHTML = ""; });
const tags = one("game[tags]");
tags.selectize = { clear() { tags.value = ""; }, addOption() {}, addItem(tag) { tags.value = [...tags.value.split(",").filter(Boolean), tag].join(","); } };
for (const name of ["embed[width]", "embed[height]"]) {
  const field = one(name); let kept = field.value;
  const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  let direct = false;
  Object.defineProperty(field, "value", { get() { return native.get.call(this); }, set(value) { direct = true; native.set.call(this, value); } });
  field.addEventListener("input", () => { if (direct) native.set.call(field, kept); else kept = native.get.call(field); direct = false; });
}
const kinds = ${JSON.stringify(game.kinds)}, note = ${JSON.stringify(game.note)};
const showAi = () => { const yes = document.querySelector('[name="ai_disclosure[ai_generated]"][value=yes]').checked;
  document.getElementById("ai").innerHTML = yes ? ["ai_graphics", "ai_audio", "ai_text", "ai_code"].map((k) => '<input type="checkbox" name="ai_disclosure[' + k + ']"' + (kinds.includes(k) ? " checked" : "") + ">").join("") + '<textarea name="ai_disclosure[disclosure]"></textarea>' : "";
  if (yes) one("ai_disclosure[disclosure]").value = note; };
document.querySelectorAll('[name="ai_disclosure[ai_generated]"]').forEach((r) => r.addEventListener("change", showAi)); showAi();
const pick = (many, done) => { const input = document.createElement("input"); input.type = "file"; input.multiple = many;
  input.addEventListener("change", async () => { for (const file of input.files) done(await (await fetch("/upload?name=" + encodeURIComponent(file.name), { method: "POST", body: file })).text()); }); input.click(); };
document.getElementById("cover").onclick = () => pick(false, (id) => { one("game[cover_image_id]").value = id; });
document.getElementById("add").onclick = () => pick(true, (id) => { const i = document.createElement("input"); i.type = "hidden"; i.name = "screenshot[" + id + "][position]"; document.getElementById("shots").append(i); });
document.getElementById("edit").onsubmit = async (event) => { event.preventDefault();
  await fetch(location.pathname, { method: "POST", body: new URLSearchParams(new FormData(event.target)) });
  const flash = document.createElement("div"); flash.className = "flash"; flash.textContent = "Saved"; document.body.append(flash); };
addEventListener("beforeunload", (event) => { event.preventDefault(); });
</script>`;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const page = (text: string, headers: Record<string, string> = {}) =>
        new Response(text, { headers: { "content-type": "text/html; charset=utf-8", ...headers } });
      const signedIn = /session=yes/.test(request.headers.get("cookie") ?? "");
      if (url.pathname === "/login") {
        if (request.method === "POST") {
          seen.passwords++;
          return new Response(null, { status: 302, headers: { location: "/my-feed", "set-cookie": "session=yes; Max-Age=99999; Path=/" } });
        }
        // The person signs in a moment after the page opens, when the test says so.
        return page(
          `<title>Log in</title><form method="post"><input name="password" type="password"></form>${habits.signedIn ? "<script>setTimeout(() => document.forms[0].submit(), 700)</script>" : ""}`,
        );
      }
      if (!signedIn) return Response.redirect(`${url.origin}/login`, 302);
      if (url.pathname === "/my-feed") return page("<title>Feed</title>");
      if (url.pathname === "/dashboard")
        return page(`<title>Creator Dashboard</title><a href="https://me.itch.io">me</a><ul>
<li><a href="https://me.itch.io/owl">Owl</a> <a href="/game/edit/6">Edit</a></li>
<li><a href="https://me.itch.io/${game.slug}">${html(game.title)}</a> <a href="/game/edit/7">Edit</a></li></ul>`);
      if (url.pathname === "/upload") {
        seen.uploads.push(url.searchParams.get("name")!);
        await request.bytes();
        return new Response(String(++picture));
      }
      if (url.pathname !== "/game/edit/7") return new Response("Not found", { status: 404 });
      if (request.method === "GET") return page(habits.remove ? form().replaceAll(habits.remove, "gone") : form());
      const sent = new URLSearchParams(await request.text());
      const get = (name: string) => sent.get(name) ?? "";
      seen.saves++;
      Object.assign(game, {
        title: get("game[title]"),
        short: get("game[short_text]"),
        description: get("game[description]"),
        genre: get("game[genre]").replace(/^\w/, (letter) => letter.toUpperCase()),
        tags: get("game[tags]")
          .split(",")
          .filter((tag) => tag && !habits.drops.includes(tag))
          .sort(),
        width: get("embed[width]"),
        height: get("embed[height]"),
        ai: get("ai_disclosure[ai_generated]"),
        kinds: ["ai_graphics", "ai_audio", "ai_text", "ai_code"].filter((kind) => sent.has(`ai_disclosure[${kind}]`)),
        note: get("ai_disclosure[disclosure]"),
        cover: get("game[cover_image_id]"),
        screenshots: [...sent.keys()].flatMap((key) => /^screenshot\[(\d+)\]/.exec(key)?.[1] ?? []),
        price: get("game[min_price]"),
        published: get("game[published]"),
      });
      habits.onSave(game);
      return new Response("ok");
    },
  });
  return { game, habits, seen, origin: `http://127.0.0.1:${server.port}`, stop: () => server.stop(true) };
}
