import { existsSync, readlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { StudioError } from "@studio/core";
import { findChrome, Page } from "@studio/playtest";
import { type Change, compare, type Field, missed, newScreenshots, type Saved, type Wanted } from "./compare.ts";
import { afterSave, catchFileInput, fillForm, type LivePage, pressSave, readDashboard, readForm } from "./form.ts";

export interface ItchOptions {
  /** The folder that keeps the sign-in. Nothing else is kept there, and deleting it signs out. */
  profile: string;
  /** Tests use their own page and no window. */
  origin?: string;
  headless?: boolean;
  signInMinutes?: number;
}

export interface Compared {
  target: string;
  id: string;
  visibility: string;
  changes: Change[];
  /** Identifies exactly what was compared. Saving refuses when the page is no longer like this. */
  seen: string;
}

export interface SaveResult {
  target: string;
  id: string;
  visibility: string;
  saved: Field[];
  /** What itch.io did not keep. */
  missed: string[];
  /** For the next comparison. */
  record: Saved;
}

const CLOSED = "The itch.io window was closed, so nothing was saved.";
const run = <A extends unknown[], R>(page: Page, work: (...args: A) => R, ...args: A) =>
  page.evaluate<Awaited<R>>(`(${work})(${args.map((arg) => JSON.stringify(arg)).join(",")})`);

/** A game's page on itch.io, changed through its edit form in a browser the user signs in with. */
export class ItchPage {
  private busy = false;
  private origin: string;

  constructor(private options: ItchOptions) {
    this.origin = options.origin ?? "https://itch.io";
  }

  /** Whether a sign-in may be kept. itch.io decides if it still works. */
  get remembered() {
    return existsSync(this.options.profile);
  }

  signOut() {
    if (this.busy) throw new StudioError("The itch.io window is open. Wait for it to finish, or close it.");
    rmSync(this.options.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }

  /** Reads the page and says what would change. Saves nothing. */
  compare(target: string, wanted: Wanted, saved: Saved | undefined, id: string | undefined, on: Progress): Promise<Compared> {
    return this.browse(on, async (page) => {
      const found = await this.edit(page, target, id, on);
      return {
        target,
        id: found.id,
        visibility: found.live.visibility,
        changes: compare(found.live, wanted, saved),
        seen: fingerprint(target, found.live, wanted),
      };
    });
  }

  /** Saves the chosen fields, if the page and the wanted values are still the ones that were confirmed. */
  save(compared: { target: string; id: string; seen: string }, fields: Field[], wanted: Wanted, saved: Saved | undefined, on: Progress) {
    const { target } = compared;
    return this.browse(on, async (page): Promise<SaveResult> => {
      const { id, live } = await this.edit(page, target, compared.id, on);
      if (fingerprint(target, live, wanted) !== compared.seen)
        throw new StudioError("The page changed since you looked at the comparison, so nothing was saved. Compare again.");
      on.stage("Filling in the page");
      const has = (field: Field) => fields.includes(field);
      const pick = <F extends "title" | "short" | "description" | "genre" | "tags" | "size" | "ai">(field: F) =>
        has(field) ? { [field]: wanted[field] } : {};
      const problems = await run(page, fillForm, {
        ...pick("title"),
        ...pick("short"),
        ...pick("description"),
        ...pick("genre"),
        ...pick("tags"),
        ...pick("size"),
        ...pick("ai"),
      });
      if (problems.length) throw changedForm(problems);
      const shots = has("screenshots") ? newScreenshots(live, wanted, saved) : [];
      if (has("cover") && wanted.cover) {
        on.stage("Uploading the cover");
        await this.upload(
          page,
          "^(?!.*(remove|delete)).*cover image",
          [wanted.cover.path],
          (now) => now.cover !== live.cover && now.cover !== "",
        );
      }
      if (shots.length) {
        on.stage("Uploading the screenshots");
        await this.upload(
          page,
          "^add screenshots",
          shots.map((shot) => shot.path),
          (now) => now.screenshots.length >= live.screenshots.length + shots.length,
        );
      }
      const ready = await this.read(page);
      if (ready.price !== live.price || ready.visibility !== live.visibility)
        throw new StudioError("The form's price or visibility changed while it was filled in, so nothing was saved.");
      on.signal.throwIfAborted();
      on.stage("Saving the page");
      await run(page, pressSave);
      let errors = "";
      for (const end = Date.now() + 30000; Date.now() < end; await Bun.sleep(250)) {
        // The page can't answer while it reloads.
        const state = await run(page, afterSave).catch(() => null);
        if (page.closed) break;
        if (!state?.done) continue;
        errors = state.errors;
        break;
      }
      if (page.closed)
        throw new StudioError("The itch.io window was closed while the page was being saved. Compare again to see what was saved.");
      on.stage("Checking what was saved");
      const after = (await this.edit(page, target, id, on)).live;
      const lost = missed(live, after, wanted, fields, shots.length);
      if (after.price !== live.price) lost.unshift(`The price changed from ${live.price} to ${after.price}. Check it on itch.io now.`);
      if (after.visibility !== live.visibility)
        lost.unshift(`The page's visibility changed from ${live.visibility} to ${after.visibility}. Check it on itch.io now.`);
      if (errors) lost.unshift(`itch.io says: ${errors.slice(0, 500)}`);
      const kept = (field: Field) => !has(field) || missed(live, after, wanted, [field], shots.length).length > 0;
      return {
        target,
        id,
        visibility: after.visibility,
        saved: fields.filter((field) => !kept(field)),
        missed: lost,
        record: {
          live: after,
          cover: kept("cover") || !wanted.cover ? (saved?.cover ?? "") : wanted.cover.hash,
          screenshots: [...(saved?.screenshots ?? []), ...(kept("screenshots") ? [] : shots.map((shot) => shot.hash))],
        },
      };
    });
  }

  /** One window at a time: Chrome can't open the same profile twice. */
  private async browse<T>(on: Progress, work: (page: Page) => Promise<T>): Promise<T> {
    if (this.busy) throw new StudioError("Another game's page is being updated. Wait for that to finish.");
    const chrome = findChrome();
    if (!chrome) throw new StudioError("Chrome, Edge or Chromium is needed to update the page. Install one and try again.");
    if (profileOpen(this.options.profile))
      throw new StudioError(
        "The itch.io Chrome window is still open. Quit it with Cmd+Q (closing the window isn't enough), then try again.",
      );
    this.busy = true;
    let page: Page | null = null;
    try {
      on.stage("Opening itch.io");
      page = await Page.openKept(chrome, this.options.profile, this.options.headless);
      page.on((method, params) => {
        // "Leave this page?" after the form was filled in. Any other question is for the user.
        if (method === "Page.javascriptDialogOpening" && params.type === "beforeunload")
          page!.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
      });
      return await work(page);
    } catch (error) {
      if (on.signal.aborted) throw new StudioError("Stopped. Nothing more was sent to itch.io.");
      if (error instanceof StudioError) throw error;
      if (page?.closed) throw new StudioError(CLOSED);
      throw new StudioError(`itch.io could not be used: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
    } finally {
      await page?.close();
      this.busy = false;
    }
  }

  private async go(page: Page, path: string) {
    // A mark on the old page tells it apart from the new one.
    await page.evaluate("void (window.__studioOld = true)").catch(() => {});
    const { errorText } = await page.send<{ errorText?: string }>("Page.navigate", { url: `${this.origin}${path}` });
    if (errorText) throw new StudioError(`itch.io can't be reached (${errorText}). Check the internet connection.`);
    for (const end = Date.now() + 30000; Date.now() < end; await Bun.sleep(200)) {
      if (page.closed) throw new StudioError(CLOSED);
      if (await page.evaluate<boolean>("!window.__studioOld && document.readyState === 'complete'").catch(() => false)) return;
    }
    throw new StudioError("itch.io did not finish loading the page. Try again.");
  }

  /** Where the window is now, or nothing when it is loading or on another site, such as one used to sign in. */
  private async path(page: Page): Promise<string> {
    const here = await page.evaluate<string>("location.href").catch(() => "");
    return here.startsWith(`${this.origin}/`) ? new URL(here).pathname : "";
  }

  /** Opens a page that needs an account. When itch.io asks for a sign-in, waits while the user does it in the window. */
  private async open(page: Page, path: string, on: Progress) {
    const signingIn = (now: string) => now === "" || /^\/(login|register|totp|user\/|captcha)/.test(now);
    await this.go(page, path);
    if ((await this.path(page)) === path) return;
    on.stage("Waiting for you to sign in, in the itch.io window");
    for (const end = Date.now() + (this.options.signInMinutes ?? 10) * 60000; Date.now() < end; await Bun.sleep(500)) {
      on.signal.throwIfAborted();
      if (page.closed) throw new StudioError(CLOSED);
      if (signingIn(await this.path(page))) continue;
      await this.go(page, path);
      if ((await this.path(page)) === path) {
        on.stage("Reading the page");
        return;
      }
      if (!signingIn(await this.path(page))) break;
    }
    throw new StudioError("You aren't signed in to itch.io with an account that can edit this game, so nothing was saved.");
  }

  /** Opens the edit form of exactly this game and reads it. */
  private async edit(page: Page, target: string, id: string | undefined, on: Progress): Promise<{ id: string; live: LivePage }> {
    const [user, slug] = target.toLowerCase().split("/") as [string, string];
    on.stage("Reading the page");
    if (!id) {
      await this.open(page, "/dashboard", on);
      const { games, hosts } = await run(page, readDashboard);
      const address = (href: string) => {
        const url = new URL(href);
        return url.hostname.toLowerCase() === `${user}.itch.io` && url.pathname.toLowerCase().replace(/\/$/, "") === `/${slug}`;
      };
      id = games.find((game) => game.links.some(address))?.id;
      if (!id)
        throw new StudioError(
          hosts.includes(`${user}.itch.io`)
            ? `There is no game at ${target} on your itch.io dashboard. Create its page first at https://itch.io/game/new, as an HTML project saved as a draft.`
            : `The account signed in to itch.io doesn't seem to be ${user}. Choose "Sign out of itch.io", then try again with the right account.`,
        );
    }
    await this.open(page, `/game/edit/${id}`, on);
    const live = await this.read(page);
    if (live.slug.toLowerCase() !== slug)
      throw new StudioError(
        `The edit page that opened is for ${live.slug}, not ${slug}, so nothing was saved. Check the itch.io project name.`,
      );
    return { id, live };
  }

  private async read(page: Page): Promise<LivePage> {
    // Parts of the form are drawn after the page has loaded.
    for (let tries = 0; ; tries++) {
      const { page: live, missing } = await run(page, readForm);
      if (live) return live;
      if (tries >= 20) throw changedForm(missing);
      await Bun.sleep(500);
    }
  }

  private async upload(page: Page, label: string, files: string[], arrived: (now: LivePage) => boolean) {
    if (!(await run(page, catchFileInput, label))) throw changedForm(["picture upload"]);
    await page.choose("window.__studioFiles", files);
    for (const end = Date.now() + 120000; Date.now() < end; await Bun.sleep(500)) {
      const { page: now } = await run(page, readForm);
      if (now && arrived(now)) return;
    }
    throw new StudioError("itch.io did not accept the pictures within two minutes, so nothing was saved.");
  }
}

export interface Progress {
  stage(text: string): void;
  signal: AbortSignal;
}

/** The form is not the one this version knows. The studio then offers the text and pictures to fill in by hand. */
export class FormChanged extends StudioError {}
const changedForm = (missing: string[]) =>
  new FormChanged(`itch.io's edit form has changed: ${missing.join(", ")} could not be filled in. Nothing was saved.`);

const fingerprint = (target: string, live: LivePage, wanted: Wanted) =>
  Bun.hash(
    JSON.stringify([target, live, { ...wanted, cover: wanted.cover?.hash, screenshots: wanted.screenshots.map((one) => one.hash) }]),
  ).toString(36);

/** True while another Chrome holds the profile. A second one started on it only opens a tab there and quits at once. */
export function profileOpen(profile: string): boolean {
  try {
    const pid = Number(readlinkSync(join(profile, "SingletonLock")).split("-").pop());
    if (!pid) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
