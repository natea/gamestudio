import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as core from "@studio/core";
import {
  type Compared,
  FIELDS,
  type Field,
  type ItchPage,
  type PictureFile,
  type Saved,
  type SaveResult,
  type Wanted,
} from "@studio/itch-page";
import { makeCover, PICTURE_BYTES, pictureMoments } from "@studio/playtest";

export const WRITE_PAGE = `Write the text for this game's store page in store/page.json, and give the game its moments for screenshots. Follow "The game's store page" in the game's instructions. Change nothing about how the game plays.`;

export const SHOTS = 5;
const FILE = /^[a-z0-9-]{1,80}\.(png|jpg)$/;

export interface StoredPicture {
  /** File name in the page's folder. */
  id: string;
  name: string;
  from: "moment" | "playtest" | "user" | "cover";
  /** Changes when the picture is taken again. */
  hash: string;
}

interface Stored {
  text: core.PageText;
  /** Fields the user has changed, which a new draft doesn't replace by itself. */
  edited: string[];
  /** A newer draft of fields the user has changed. */
  offered: Partial<core.PageText>;
  size: { width: number; height: number };
  /** Whether the words were written with AI. Only the user knows. */
  textByAi: boolean | null;
  pictures: StoredPicture[];
  shots: string[];
  cover: string | null;
  /** The picture under the cover's title, when the studio made it. */
  coverFrom: string | null;
  itch?: { target: string; id: string; saved?: Saved };
}

const NEW: Stored = {
  text: { short: "", description: "", genre: "", tags: [] },
  edited: [],
  offered: {},
  size: { width: 960, height: 540 },
  textByAi: null,
  pictures: [],
  shots: [],
  cover: null,
  coverFrom: null,
};

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "picture";
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface PageTools {
  /** Opens itch.io. One browser is shared by every game. */
  itch: () => ItchPage;
  build: (signal: AbortSignal) => Promise<{ ok: boolean; error?: string }>;
  playtest: () => Promise<unknown>;
}

/** What a game's store page says and shows, kept in the project's .studio folder, where releases and coding agents leave it alone. */
export class StorePage {
  private data: Stored;
  private compared: Compared | null = null;
  private result: Omit<SaveResult, "record"> | null = null;
  private problem = "";

  constructor(
    private root: string,
    private tools: PageTools,
  ) {
    this.data = { ...NEW, ...(existsSync(this.path) ? (core.readJson(this.path) as Partial<Stored>) : {}) };
  }

  private get path() {
    return join(this.root, ".studio", "page.json");
  }
  get folder() {
    return join(this.root, ".studio", "page");
  }
  get textByAi() {
    return this.data.textByAi;
  }

  private save(changes: Partial<Stored>) {
    this.data = { ...this.data, ...changes };
    // What was compared is no longer what would be saved.
    this.compared = null;
    core.writeJson(this.path, this.data);
  }

  state() {
    const { text, edited, offered, size, textByAi, pictures, shots, cover, coverFrom } = this.data;
    const problems = this.problems();
    return {
      ...{ text, edited, offered, size, textByAi, pictures, shots, cover, coverFrom, problems },
      html: core.pageHtml(text.description),
      folder: this.folder,
      compared: this.compared,
      result: this.result,
      problem: this.problem,
    };
  }

  /** What keeps the page from being saved to a store. */
  private problems(): string[] {
    return [
      ...core.pageProblems(this.data.text),
      ...(this.data.textByAi === null ? ["Say whether the words in the game and on this page were written with AI."] : []),
    ];
  }

  /** Text from the coding agent. Fields the user has changed keep their text, and the new one is offered beside it. */
  receive(text: core.PageText) {
    const next = { ...this.data.text };
    const offered: Record<string, unknown> = {};
    for (const field of core.TEXT_FIELDS) {
      if (!this.data.edited.includes(field)) Object.assign(next, { [field]: text[field] });
      else if (!equal(next[field], text[field])) offered[field] = text[field];
    }
    this.save({ text: next, offered });
    return Object.keys(offered);
  }

  /** Use or drop the newer draft of one field. */
  answerOffer(field: string, use: boolean) {
    const { [field as keyof core.PageText]: draft, ...offered } = this.data.offered;
    if (draft === undefined) throw new core.StudioError("There is no newer draft of that.");
    this.save({
      offered,
      ...(use ? { text: { ...this.data.text, [field]: draft }, edited: this.data.edited.filter((one) => one !== field) } : {}),
    });
  }

  edit(input: Record<string, unknown>) {
    const { data } = this;
    const text = { ...data.text };
    for (const field of ["short", "description", "genre"] as const)
      if (typeof input[field] === "string") text[field] = (input[field] as string).trim();
    if (Array.isArray(input.tags))
      text.tags = [...new Set(input.tags.map((tag) => String(tag).trim().toLowerCase().replace(/\s+/g, "-")))].filter(Boolean);
    const changed = core.TEXT_FIELDS.filter((field) => !equal(text[field], data.text[field]));
    const problems = core.pageProblems(Object.fromEntries(changed.map((field) => [field, text[field]])));
    if (problems.length) throw new core.StudioError(problems.join(" "));
    const changes: Partial<Stored> = { text, edited: [...new Set([...data.edited, ...changed])] };
    if (typeof input.textByAi === "boolean") changes.textByAi = input.textByAi;
    if (input.width !== undefined || input.height !== undefined) {
      const size = { width: Number(input.width), height: Number(input.height) };
      if (!Object.values(size).every((one) => Number.isInteger(one) && one >= 200 && one <= 4000))
        throw new core.StudioError("The player size must be whole numbers from 200 to 4000.");
      changes.size = size;
    }
    const known = (id: unknown) => data.pictures.some((one) => one.id === id && one.from !== "cover");
    if (Array.isArray(input.shots)) {
      const shots = [...new Set(input.shots.map(String))];
      if (!shots.every(known)) throw new core.StudioError("That picture is no longer here.");
      if (shots.length > SHOTS) throw new core.StudioError(`Choose at most ${SHOTS} screenshots.`);
      changes.shots = shots;
    }
    this.save(changes);
  }

  picture(id: string): string | null {
    const path = join(this.folder, id);
    return FILE.test(id) && existsSync(path) ? path : null;
  }

  private keep(name: string, from: StoredPicture["from"], data: Uint8Array): StoredPicture {
    const stem = from === "cover" ? "cover" : `${from}-${slug(name)}`;
    const id = `${stem}.${data[0] === 0x89 ? "png" : "jpg"}`;
    mkdirSync(this.folder, { recursive: true });
    for (const other of readdirSync(this.folder)) if (other === `${stem}.png` || other === `${stem}.jpg`) rmSync(join(this.folder, other));
    writeFileSync(join(this.folder, id), data);
    return { id, name, from, hash: Bun.hash(data).toString(36) };
  }

  /** The user's own picture, as a screenshot or as the cover. */
  add(name: string, data: Uint8Array, cover: boolean) {
    const facts = core.inspect(data);
    if (facts.format !== "png" && facts.format !== "jpg") throw new core.StudioError("Use a PNG or JPEG picture.");
    if (data.length > PICTURE_BYTES) throw new core.StudioError("That picture is larger than 3 MB.");
    if (cover && ((facts.width ?? 0) < 315 || (facts.height ?? 0) < 250))
      throw new core.StudioError(
        `That picture is ${facts.width} × ${facts.height}. A cover needs at least 315 × 250, and 630 × 500 looks best.`,
      );
    const { data: now } = this;
    if (cover) {
      const picture = this.keep("Cover", "cover", data);
      this.save({ pictures: [...now.pictures.filter((one) => one.from !== "cover"), picture], cover: picture.id, coverFrom: null });
      return;
    }
    const picture = this.keep(`${name.replace(/\.[^.]*$/, "")}-${crypto.randomUUID().slice(0, 6)}`, "user", data);
    picture.name = name.slice(0, 100);
    this.save({
      pictures: [...now.pictures, picture],
      shots: now.shots.length < SHOTS ? [...now.shots, picture.id] : now.shots,
    });
  }

  remove(id: string) {
    const path = this.picture(id);
    if (!path) throw new core.StudioError("That picture is no longer here.");
    rmSync(path);
    this.save({
      pictures: this.data.pictures.filter((one) => one.id !== id),
      shots: this.data.shots.filter((one) => one !== id),
      ...(this.data.cover === id ? { cover: null, coverFrom: null } : {}),
    });
  }

  /** Pictures of the moments the game offers, or of its latest playtest when it offers none. Returns what went wrong with some. */
  async take(title: string, stage: (text: string) => void, signal: AbortSignal): Promise<string[]> {
    stage("Building");
    const built = await this.tools.build(signal);
    if (!built.ok) throw new core.StudioError(`The build failed: ${built.error}`);
    stage("Taking pictures of the game");
    const { pictures, problems } = await pictureMoments(join(this.root, "dist"));
    signal.throwIfAborted();
    let taken: StoredPicture[];
    if (pictures.length) {
      const used = new Set<string>();
      taken = pictures.map(({ name, data }) => {
        let unique = name;
        for (let n = 2; used.has(slug(unique)); n++) unique = `${name} ${n}`;
        used.add(slug(unique));
        return this.keep(unique, "moment", data);
      });
    } else {
      const folder = join(this.root, ".playtest");
      const files = () => (existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith(".png")) : []);
      if (!files().length) await this.tools.playtest();
      taken = files().map((file) =>
        this.keep(file.replace(/^\d+-|\.png$/g, "").replaceAll("-", " "), "playtest", readFileSync(join(folder, file))),
      );
      if (!taken.length) throw new core.StudioError("The game offers no moments and its playtest left no pictures. Add your own instead.");
    }
    const { data } = this;
    const kept = data.pictures.filter((one) => one.from === "user" || one.from === "cover");
    const ids = new Set([...taken, ...kept].map((one) => one.id));
    for (const old of data.pictures) if (!ids.has(old.id)) rmSync(join(this.folder, old.id), { force: true });
    const shots = data.shots.filter((id) => ids.has(id));
    this.save({ pictures: [...taken, ...kept], shots: shots.length ? shots : taken.slice(0, SHOTS).map((one) => one.id) });
    // The user's own cover stays. One made here follows its picture.
    if (!data.cover || data.coverFrom) {
      stage("Making the cover");
      await this.cover(ids.has(data.coverFrom ?? "") ? data.coverFrom! : taken[0]!.id, title);
    }
    return problems;
  }

  /** Make the cover from a picture, with the game's name over it. */
  async cover(id: string, title: string) {
    const path = this.picture(id);
    if (!path) throw new core.StudioError("That picture is no longer here.");
    const picture = this.keep("Cover", "cover", await makeCover(path, title));
    this.save({ pictures: [...this.data.pictures.filter((one) => one.from !== "cover"), picture], cover: picture.id, coverFrom: id });
  }

  /** The name is part of the cover the studio made. */
  async renamed(title: string) {
    if (this.data.coverFrom && this.picture(this.data.coverFrom)) await this.cover(this.data.coverFrom, title);
    this.compared = null;
  }

  private wanted(title: string, manifest: core.Manifest): Wanted {
    const problems = this.problems();
    if (problems.length) throw new core.StudioError(problems.join(" "));
    const { text, size, shots, cover, pictures, textByAi } = this.data;
    const file = (id: string): PictureFile => {
      const path = this.picture(id);
      if (!path) throw new core.StudioError("A chosen picture is missing. Take the pictures again.");
      return { path, hash: pictures.find((one) => one.id === id)!.hash };
    };
    const answers = core.aiAnswers(manifest, textByAi);
    return {
      title,
      short: text.short,
      description: core.pageHtml(text.description),
      genre: text.genre,
      tags: text.tags,
      size,
      ai: {
        graphics: answers.graphics !== "",
        sound: answers.sound !== "",
        text: textByAi === true,
        code: true,
        note: core.aiNote(answers),
      },
      cover: cover ? file(cover) : null,
      screenshots: shots.map(file),
    };
  }

  /** Checked before the browser opens, so a mistake is reported at once. */
  check(target: string, title: string) {
    if (!core.isItchTarget(target)) throw new core.StudioError("Write the itch.io project as username/game.");
    this.wanted(title, core.loadManifest(this.root));
  }

  async compare(target: string, title: string, stage: (text: string) => void, signal: AbortSignal) {
    await this.report(async () => {
      const known = this.data.itch?.target === target ? this.data.itch : undefined;
      const wanted = this.wanted(title, core.loadManifest(this.root));
      const compared = await this.tools.itch().compare(target, wanted, known?.saved, known?.id, { stage, signal });
      this.save({ itch: { target, id: compared.id, saved: known?.saved } });
      this.compared = compared;
    });
  }

  /** Throws unless this is the comparison on the screen. */
  confirmed(target: string, seen: string, fields: unknown): { compared: Compared; fields: Field[] } {
    const { compared } = this;
    if (!compared || compared.target !== target || compared.seen !== seen)
      throw new core.StudioError("The comparison is out of date. Compare again before you save.");
    const chosen = (Array.isArray(fields) ? fields : []).filter((field): field is Field => Object.hasOwn(FIELDS, String(field)));
    if (!chosen.length || !chosen.every((field) => compared.changes.some((change) => change.field === field)))
      throw new core.StudioError("Choose at least one change to save.");
    return { compared, fields: chosen };
  }

  async send(confirmed: { compared: Compared; fields: Field[] }, title: string, stage: (text: string) => void, signal: AbortSignal) {
    await this.report(async () => {
      const { compared, fields } = confirmed;
      const wanted = this.wanted(title, core.loadManifest(this.root));
      const { record, ...result } = await this.tools.itch().save(compared, fields, wanted, this.data.itch?.saved, { stage, signal });
      this.save({ itch: { target: result.target, id: result.id, saved: record } });
      this.result = result;
    });
  }

  dismiss() {
    this.compared = null;
    this.result = null;
    this.problem = "";
  }

  /** The browser can be open for minutes, so the screen learns the outcome from the state. */
  private async report(work: () => Promise<void>) {
    this.dismiss();
    try {
      await work();
    } catch (error) {
      this.compared = null;
      this.problem = error instanceof Error ? error.message : String(error);
      if (!(error instanceof core.StudioError)) console.error(error);
    }
  }

  /** The description as a file beside the pictures, for filling in a form by hand. */
  writeByHand() {
    mkdirSync(this.folder, { recursive: true });
    writeFileSync(join(this.folder, "description.html"), core.pageHtml(this.data.text.description));
  }
}
