/**
 * Functions that run inside itch.io's edit page. Each is sent to the browser as text, so it can only use what is inside it.
 * itch.io has no API for editing a page, so these fill in the same form a person would.
 */

/** What the edit form holds now. */
export interface LivePage {
  title: string;
  slug: string;
  short: string;
  /** HTML, as itch.io keeps it. */
  description: string;
  genre: string;
  tags: string[];
  /** Null when the form has no player size, for example when the game fills the window. */
  size: { width: number; height: number } | null;
  ai: { generated: boolean | null; graphics: boolean; sound: boolean; text: boolean; code: boolean; note: string };
  cover: string;
  screenshots: string[];
  /** Read before and after, and never written. */
  price: string;
  visibility: string;
}

export interface Fill {
  title?: string;
  short?: string;
  description?: string;
  genre?: string;
  tags?: string[];
  size?: { width: number; height: number };
  ai?: { graphics: boolean; sound: boolean; text: boolean; code: boolean; note: string };
}

/** Reads the form, or names the parts that can't be found. */
export function readForm(): { page: LivePage; missing: [] } | { page: null; missing: string[] } {
  const all = (name: string) => [...document.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)];
  const one = (name: string) => all(name)[0];
  const buttons = [...document.querySelectorAll<HTMLElement>("button, a.button, .button")];
  const button = (pattern: RegExp) => buttons.some((each) => pattern.test((each.textContent ?? "").trim()));
  const tags = one("game[tags]") as (HTMLInputElement & { selectize?: unknown }) | undefined;
  const needed: [string, unknown][] = [
    ["title", one("game[title]")],
    ["address", one("game[slug]")],
    ["short text", one("game[short_text]")],
    ["description", one("game[description]") && document.querySelector(".redactor-layer")],
    ["genre", one("game[genre]") && document.getElementById("game_genre_input")],
    ["tags", tags?.selectize],
    ["AI disclosure", all("ai_disclosure[ai_generated]").length === 2],
    ["cover", one("game[cover_image_id]") && button(/^(?!.*(remove|delete)).*cover image/i)],
    ["screenshots", button(/^add screenshots/i)],
    ["price", one("game[min_price]")],
    ["visibility", all("game[published]").some((each) => each.checked)],
    ["Save button", button(/^save$/i)],
  ];
  const missing = needed.filter(([, found]) => !found).map(([name]) => name);
  if (missing.length) return { page: null, missing };
  const on = (name: string) => one(`ai_disclosure[${name}]`)?.checked === true;
  const picked = all("ai_disclosure[ai_generated]").find((each) => each.checked)?.value;
  const [width, height] = [one("embed[width]"), one("embed[height]")];
  const genre = one("game[genre]")!.value;
  return {
    missing: [],
    page: {
      title: one("game[title]")!.value,
      slug: one("game[slug]")!.value,
      short: one("game[short_text]")!.value,
      description: one("game[description]")!.value,
      genre: !genre || genre === "none" ? "" : (document.getElementById("game_genre_input") as HTMLInputElement).value,
      tags: tags!.value.split(",").filter(Boolean),
      size: width && height ? { width: Number(width.value), height: Number(height.value) } : null,
      ai: {
        generated: picked ? picked === "yes" : null,
        graphics: on("ai_graphics"),
        sound: on("ai_audio"),
        text: on("ai_text"),
        code: on("ai_code"),
        note: one("ai_disclosure[disclosure]")?.value ?? "",
      },
      cover: one("game[cover_image_id]")!.value,
      screenshots: [...document.querySelectorAll<HTMLInputElement>("[name^='screenshot[']")].flatMap(
        (each) => /^screenshot\[(\d+)\]\[position\]$/.exec(each.name)?.[1] ?? [],
      ),
      price: ["game[payment_mode]", "game[min_price]", "game[suggested_price]"].map((name) => one(name)?.value ?? "").join(" | "),
      visibility: all("game[published]").find((each) => each.checked)!.value,
    },
  };
}

/** Fills in the given fields without saving. Returns the parts that could not be filled in. */
export async function fillForm(fill: Fill): Promise<string[]> {
  const problems: string[] = [];
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  const all = (name: string) => [...document.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)];
  // Through the browser's own setter: parts of the form put the old value back when it is set directly.
  const set = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    const kind = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(kind.prototype, "value")!.set!.call(field, value);
    for (const type of ["input", "change", "blur"]) field.dispatchEvent(new Event(type, { bubbles: true }));
  };
  if (fill.title !== undefined) set(all("game[title]")[0]!, fill.title);
  if (fill.short !== undefined) set(all("game[short_text]")[0]!, fill.short);
  if (fill.description !== undefined) {
    const area = all("game[description]")[0]!;
    const layer =
      area.closest(".redactor-box")?.querySelector<HTMLElement>(".redactor-layer") ??
      document.querySelector<HTMLElement>(".redactor-layer")!;
    layer.innerHTML = fill.description;
    layer.dispatchEvent(new Event("input", { bubbles: true }));
    layer.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
    try {
      // biome-ignore lint/suspicious/noExplicitAny: the page's own editor.
      (window as any).jQuery(area).redactor("code.sync");
    } catch {
      // The field is checked below either way.
    }
    if (area.value.replace(/\s/g, "") !== fill.description.replace(/\s/g, "")) area.value = layer.innerHTML;
  }
  if (fill.genre !== undefined) {
    const box = document.getElementById("game_genre_input") as HTMLInputElement;
    box.focus();
    box.value = fill.genre;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    await wait(500);
    const list = document.getElementById(box.getAttribute("aria-controls") ?? "");
    const option = [...(list?.querySelectorAll<HTMLElement>("*") ?? [])].find(
      (each) => !each.children.length && each.textContent?.trim().toLowerCase() === fill.genre!.toLowerCase(),
    );
    if (option)
      for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"])
        option.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    else problems.push(`genre (itch.io has no "${fill.genre}")`);
    await wait(300);
  }
  if (fill.tags) {
    // biome-ignore lint/suspicious/noExplicitAny: the page's own tag field.
    const box = (all("game[tags]")[0] as any).selectize;
    box.clear();
    for (const tag of fill.tags) {
      box.addOption({ value: tag, text: tag });
      box.addItem(tag);
    }
  }
  if (fill.size)
    for (const [name, value] of Object.entries(fill.size)) for (const field of all(`embed[${name}]`)) set(field, String(value));
  if (fill.ai) {
    const { note, ...kinds } = fill.ai;
    all("ai_disclosure[ai_generated]")
      .find((each) => each.value === (Object.values(kinds).some(Boolean) ? "yes" : "no"))!
      .click();
    await wait(500);
    for (const [name, wanted] of Object.entries({
      ai_graphics: kinds.graphics,
      ai_audio: kinds.sound,
      ai_text: kinds.text,
      ai_code: kinds.code,
    })) {
      const field = all(`ai_disclosure[${name}]`)[0];
      if (!field) problems.push(`AI disclosure (${name.slice(3)})`);
      else if (field.checked !== wanted) field.click();
    }
    const details = document.querySelector<HTMLTextAreaElement>('[name="ai_disclosure[disclosure]"]');
    if (details) set(details, note);
    else problems.push("AI disclosure (details)");
  }
  return problems;
}

/** Presses an upload button and keeps the file input it would open, so files can be given to it without a dialog. */
export function catchFileInput(label: string): boolean {
  const page = window as unknown as { __studioFiles?: HTMLInputElement };
  page.__studioFiles = undefined;
  const open = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === "file") page.__studioFiles = this;
    else open.call(this);
  };
  const wanted = new RegExp(label, "i");
  [...document.querySelectorAll<HTMLElement>("button, a.button, .button")]
    .find((each) => wanted.test((each.textContent ?? "").trim()))
    ?.click();
  HTMLInputElement.prototype.click = open;
  return page.__studioFiles !== undefined;
}

export function pressSave() {
  (window as unknown as { __studioSaved?: boolean }).__studioSaved = true;
  [...document.querySelectorAll<HTMLElement>("form button, form .button")]
    .find((each) => /^save$/i.test((each.textContent ?? "").trim()))!
    .click();
}

/** What the page says after Save: nothing yet, a reload, or a message. */
export function afterSave(): { done: boolean; errors: string } {
  const same = (window as unknown as { __studioSaved?: boolean }).__studioSaved === true;
  // biome-ignore lint/performance/useDomNodeTextContent: only what the user would see counts.
  const errors = document.querySelector<HTMLElement>(".form_errors")?.innerText.trim() ?? "";
  // biome-ignore lint/performance/useDomNodeTextContent: hidden messages are not for this save.
  const flash = document.querySelector<HTMLElement>(".flash, .global_flash")?.innerText.trim() ?? "";
  return { done: !same || Boolean(errors || flash), errors };
}

/** Edit pages on the dashboard, with the game addresses shown next to each, and every account the page links to. */
export function readDashboard(): { games: { id: string; links: string[] }[]; hosts: string[] } {
  const links = (root: ParentNode) => [...root.querySelectorAll<HTMLAnchorElement>("a[href]")].map((each) => each.href);
  const games = new Map<string, string[]>();
  for (const edit of document.querySelectorAll<HTMLAnchorElement>('a[href*="/game/edit/"]')) {
    const id = /\/game\/edit\/(\d+)/.exec(edit.href)?.[1];
    if (!id || games.has(id)) continue;
    // The largest box around this link that belongs to no other game.
    let row: Element = edit;
    const alone = (box: Element) =>
      links(box).every((href) => {
        const other = /\/game\/edit\/(\d+)/.exec(href)?.[1];
        return !other || other === id;
      });
    while (row.parentElement && row.parentElement !== document.body && alone(row.parentElement)) row = row.parentElement;
    games.set(id, links(row));
  }
  const hosts = new Set(links(document).map((href) => new URL(href).hostname.toLowerCase()));
  return { games: [...games].map(([id, found]) => ({ id, links: found })), hosts: [...hosts] };
}
