import { randomBytes, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import * as core from "@studio/core";
import { isStore } from "@studio/minecraft";
import { listen, type Share } from "@studio/playtest";
import { isLive, type LiveLink, liveSockets, showLive } from "./live.ts";
import type { Attachment, OpenProject } from "./project.ts";
import { SetupNeeded, type Studio } from "./studio.ts";

const escaped = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

/** The label is in the page itself, so it also shows before the studio has let anyone in. */
const pageHtml = (label = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${label && `${escaped(label)} - `}Game Studio</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/app.css"></head><body${label && ` data-label="${escaped(label)}"`}><div id="app"></div><script type="module" src="/app.js"></script></body></html>`;

/** Serves the studio's own page and its API, to this computer and to the shared address when there is one. */
export function serveStudio(
  studio: Studio,
  ui: string,
  {
    token = randomBytes(24).toString("base64url"),
    label,
    ...options
  }: { port?: number; share?: Share; token?: string; label?: string } = {},
) {
  const allowed = (request: Request) => {
    const given = Buffer.from(request.headers.get("x-studio-token") ?? "");
    const wanted = Buffer.from(token);
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  };

  const html = pageHtml(label);
  /** The same studio over HTTPS, without its key. */
  const secure = () => (server.securePort ? `https://${options.share!.name}:${server.securePort}/` : null);
  const server: ReturnType<typeof listen<LiveLink>> = listen<LiveLink>(
    async (request, upgrade) => {
      const url = new URL(request.url);
      const host = request.headers.get("host")!;
      const origin = request.headers.get("origin");
      // http: or https:, whichever this request came over.
      if (origin !== null && origin !== `${url.protocol}//${host}`) return new Response("Not allowed.", { status: 403 });
      // The only answer besides the page itself that needs no key.
      if (url.pathname === "/health" && request.method === "GET")
        return Response.json(studio.healthCheck(), { headers: { "cache-control": "no-store" } });
      // Its address holds a key of its own, which only the studio's page is told. A frame and a WebSocket can't send the studio's key.
      if (isLive(url.pathname)) return showLive(studio.minecraft.live, request, url, upgrade);
      if (!url.pathname.startsWith("/api/")) return page(html, url, ui, host.slice(0, host.lastIndexOf(":")));
      if (!allowed(request)) return Response.json({ error: "Open the studio from its own link." }, { status: 401 });
      try {
        if (url.pathname === "/api/state" && request.method === "GET") return Response.json({ ...studio.state(), secure: secure() });
        return await api(studio, request, url);
      } catch (error) {
        if (error instanceof core.StudioError) return Response.json({ error: error.message }, { status: 400 });
        console.error(error);
        return Response.json({ error: "Something went wrong in the studio. The terminal it runs in has the details." }, { status: 500 });
      }
    },
    { ...options, securePort: options.port && options.port + 1, maxRequestBodySize: 64 * 1048576, idleTimeout: 240, sockets: liveSockets },
  );
  const link = (name: string) => `http://${name}:${server.port}/#${token}`;
  return {
    port: server.port,
    token,
    url: link("127.0.0.1"),
    shared: options.share ? link(options.share.name) : null,
    get secure() {
      return secure();
    },
    stop: server.stop,
  };
}

function page(html: string, { pathname, protocol }: URL, ui: string, name: string) {
  const headers = {
    "content-security-policy": `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src blob:; connect-src 'self' blob:; frame-src ${protocol}//${name}:*; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  };
  if (pathname === "/") return new Response(html, { headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
  if (pathname === "/app.js" || pathname === "/app.css") return new Response(Bun.file(join(ui, pathname)), { headers });
  return new Response("Not found.", { status: 404, headers });
}

async function api(studio: Studio, request: Request, url: URL): Promise<Response> {
  const parts = url.pathname.slice(5).split("/").map(decodeURIComponent);
  const done = (value: unknown = {}) => Response.json(value);
  const get = request.method === "GET";
  if (!get && request.method !== "POST") return Response.json({ error: "Not allowed." }, { status: 405 });
  const upload = ["upload", "attach", "picture"].includes(parts[2] ?? "");
  if (parts[0] === "speech" && !get) {
    if (!studio.speech) throw new core.StudioError("Speech to text is not set up for this studio.");
    return done({ text: await studio.speech.write(await request.bytes()) });
  }
  const body = get || upload ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
  const text = (name: string) => String(body[name] ?? "").trim();

  if (parts[0] === "agent" && parts[1] === "model" && !get) {
    return done(
      await studio.setModel({
        agent: body.agent,
        model: text("model"),
        address: text("address"),
        key: String(body.key ?? "").trim() || undefined,
        networkIsPrivate: body.networkIsPrivate === true,
        context: body.context ? Number(body.context) : undefined,
        sees: body.sees === true,
      }),
    );
  }
  if (parts[0] === "agent" && parts[1] === "models" && !get) return done(await studio.agentModels(body.agent));
  if (parts[0] === "agent" && !get) {
    if (body.agent !== undefined) return done(await studio.setAgent(body.agent));
    await studio.checkAgents();
    return done(studio.state().agent);
  }
  if (parts[0] === "host" && !get) {
    if (parts[1] === "remove") await studio.removeHost();
    else if (parts[1] === "check") await studio.checkHost();
    else
      await studio.setHost({
        address: text("address"),
        password: String(body.password ?? "") || undefined,
        networkIsPrivate: body.networkIsPrivate === true,
      });
    return done(studio.state().host);
  }
  if (parts[0] === "higgsfield" && !get) {
    if (parts[1] === "remove") await studio.removeHiggsfield();
    else await studio.setHiggsfield(text("key"));
    return done(studio.state().higgsfield ?? {});
  }
  if (parts[0] === "higgsfield-plan" && !get) {
    if (parts[1] === "remove") studio.removePlan();
    else await studio.setPlan(body.model);
    return done(studio.state().higgsfieldPlan ?? {});
  }
  if (parts[0] === "pictures" && !get) {
    studio.setPictures(body.maker);
    return done();
  }
  if (parts[0] === "elevenlabs" && !get) {
    if (parts[1] === "remove") await studio.removeElevenLabs();
    else await studio.setElevenLabs(text("key"));
    return done(studio.state().elevenlabs ?? {});
  }
  if (parts[0] === "sounds" && !get) {
    studio.setSounds(body.maker);
    return done();
  }
  if (parts[0] === "music" && !get) {
    studio.setMusic(body.maker);
    return done();
  }
  if (parts[0] === "itch" && parts[1] === "sign-out" && !get) {
    studio.itch.signOut();
    return done();
  }
  if (parts[0] === "minecraft" && !get) {
    if (parts[1] === "setup") studio.setUpMinecraft();
    else if (parts[1] === "token") await studio.setToken(body.store, text("token"));
    else if (parts[1] === "forget") await studio.removeToken(body.store);
    else return Response.json({ error: "No such address." }, { status: 404 });
    return done();
  }
  if (parts[0] === "limits" && !get) {
    studio.setLimits(body);
    return done();
  }
  if (parts[0] === "drain" && !get) {
    if (parts[1] === "cancel") studio.cancelDrain();
    // Shorter than a connection may stay quiet. The deploy asks again for as long as it wants to wait.
    else return done(await studio.drain(Math.min(200, Math.max(0, Number(body.seconds) || 0))));
    return done();
  }
  if (parts[0] !== "projects") return Response.json({ error: "No such address." }, { status: 404 });
  const answer = () => projects(studio, request, url, parts, body);
  // Stopping a change or a mod that is being played is always allowed, and so is moving its picture to another tab. Everything else that is sent to a game changes it.
  return get || parts[2] === "stop" || (parts[2] === "play" && parts[3]) ? answer() : studio.change(parts[1] ?? "", answer);
}

/** What can be done with a mod. The rest is about store pages on itch.io, styles and selling, which only web games have. */
const MOD_ACTIONS = new Set([
  ...["ask", "attach", "stop", "restore", "rename", "license", "release", "store", "play"],
  ...["plan", "remove", "generate", "cancel", "use", "upload", "size"],
]);

async function projects(studio: Studio, request: Request, url: URL, parts: string[], body: Record<string, unknown>): Promise<Response> {
  const done = (value: unknown = {}) => Response.json(value);
  const get = request.method === "GET";
  const text = (name: string) => String(body[name] ?? "").trim();
  if (!parts[1] && !get) {
    const engine = text("engine");
    if (engine && !Object.hasOwn(core.ENGINES, engine)) throw new core.StudioError("Choose Phaser or three.js.");
    const kind = text("kind");
    if (kind && kind !== "web" && kind !== "minecraft") throw new core.StudioError("Choose a web game or a Minecraft mod.");
    try {
      const project = await studio.create({
        description: text("description"),
        name: text("name") || undefined,
        engine: (engine as core.Engine) || undefined,
        kind: (kind as core.Kind) || undefined,
        intent: core.parseIntent(body.intent),
      });
      return done({ id: project.id });
    } catch (error) {
      // Not a problem yet: the page shows what will be downloaded, and the user decides.
      if (error instanceof SetupNeeded) return done({ needs: "minecraft-setup" });
      throw error;
    }
  }

  const project = await studio.project(parts[1] ?? "");
  const action = parts[2];
  if (get) {
    if (!action) return done(await project.state());
    const path =
      action === "file"
        ? project.file(parts[3]!, Number(parts[4]), parts[5] === "pixel")
        : action === "kept"
          ? project.keptFile(parts[3]!)
          : action === "attachment"
            ? project.attachment(parts[3]!)
            : action === "picture"
              ? project.page.picture(parts[3]!)
              : action === "mod"
                ? project.modFile(parts[3]!)
                : action === "released"
                  ? project.releaseFile(parts[3]!)
                  : null;
    // Never shown as a page, whatever the file contains.
    return path
      ? new Response(Bun.file(path), { headers: { "content-type": "application/octet-stream" } })
      : Response.json({ error: "No such file." }, { status: 404 });
  }
  if (project.isMod && !MOD_ACTIONS.has(action ?? "")) throw new core.StudioError("That is for web games, and this is a Minecraft mod.");
  const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
  switch (action) {
    case "ask": {
      // Checked here, so a missing file is reported to the page instead of the terminal.
      const files = project.attachments(Array.isArray(body.files) ? (body.files as Attachment[]) : []);
      if (!text("text") && !files.length) throw new core.StudioError("Write what you want to change.");
      // The answer can take many minutes, so the page follows it through the project's state.
      void studio.hold(project.id, () => project.ask(text("text"), files)).catch((error) => console.error(error));
      return done();
    }
    case "attach":
      return done(project.attach(url.searchParams.get("name") ?? "file", await request.bytes()));
    case "stop":
      project.stop();
      return done();
    case "play":
      if (parts[3] === "stop") project.stopPlaying();
      else if (parts[3] === "show" || parts[3] === "leave") project.showPlaying(text("tab"), parts[3] === "show");
      else if (parts[3]) return Response.json({ error: "No such address." }, { status: 404 });
      else project.play({ fresh: body.fresh === true, tab: text("tab") });
      return done();
    case "restore":
      if (!project.isMod) await project.restore(text("checkpoint"));
      // A mod is tested again, which takes minutes. The conversation says how it went.
      else follow(studio, project, () => project.restore(text("checkpoint")));
      return done();
    case "rename":
      await project.rename(text("name"));
      return done();
    case "picture":
      if (project.isUsingPage) throw new core.StudioError("The store page is being used right now. Wait for that to finish.");
      project.page.add(url.searchParams.get("name") ?? "picture", await request.bytes(), url.searchParams.get("cover") === "yes");
      return done();
    case "page":
      return done(await storePage(studio, project, parts[3] ?? "", body, text));
    case "intent":
      await project.settings((info) => {
        info.intent = core.parseIntent(body.intent);
      });
      return done();
    case "confirm":
      await project.settings((info) =>
        core.confirmCondition(info, text("model"), text("condition"), new Date().toISOString().slice(0, 10)),
      );
      return done();
    case "style":
      await project.settings((info) => {
        info.style = text("asset") ? { asset: text("asset"), version: Number(body.version) } : undefined;
      });
      return done();
    case "plan":
      await project.edit("Changed the asset list", () => {
        const type = text("type") as core.AssetType;
        if (!core.TYPES.includes(type) || !text("description")) throw new core.StudioError("Give the asset a type and a description.");
        const current = core.loadManifest(project.root).assets.find((asset) => asset.id === text("id"));
        // Only the agent knows which items and blocks there are.
        if (project.isMod && !current)
          throw new core.StudioError("Ask in the chat for a new item or block. Its picture then appears here.");
        const limits = { ...current?.limits, ...(body.limits as object) };
        core.planAssets(project.root, [{ id: text("id"), type, purpose: text("purpose"), description: text("description"), limits }]);
      });
      return done();
    case "remove":
      if (project.isMod) await project.removePicture(text("id"));
      else await project.edit(`Removed ${text("id")}`, () => core.removeAsset(project.root, text("id")));
      return done();
    case "generate":
      project.generate(ids, text("note"), Array.isArray(body.references) ? body.references.map(String) : []);
      return done();
    case "cancel":
      await project.assets.cancel(text("job"));
      return done();
    case "use":
      if (project.isMod) {
        // Its test takes minutes and can wait for other work, so the page follows it through the project's state.
        project.usePicture(text("id"), Number(body.version), body.anyway === true);
        void studio.hold(project.id, () => project.testPictures()).catch((error) => console.error(error));
        return done();
      }
      await project.swap(`Changed the version of ${text("id")}`, () => core.useVersion(project.root, text("id"), Number(body.version)));
      return done();
    case "size": {
      const size = Number(body.size);
      if (!project.isMod || (size !== 16 && size !== 32)) throw new core.StudioError("Choose 16×16 or 32×32.");
      await project.resizePicture(text("id"), size, Number(body.version) || undefined);
      void studio.hold(project.id, () => project.testPictures()).catch((error) => console.error(error));
      return done();
    }
    case "upload": {
      const id = url.searchParams.get("id") ?? "";
      const license = url.searchParams.get("license")?.trim();
      if (!license) throw new core.StudioError("Say what license the file has, or that you made it.");
      const data = await request.bytes();
      const originalName = (url.searchParams.get("name") ?? "file").slice(0, 200);
      const label = `Added your own file for ${id}`;
      const add = () =>
        core.addVersion(project.root, id, data, {
          source: "user",
          date: new Date().toISOString(),
          models: [],
          steps: [],
          license,
          originalName,
        });
      if (project.isMod) {
        await project.addPicture(id, label, add);
        void studio.hold(project.id, () => project.testPictures()).catch((error) => console.error(error));
      } else await project.swap(label, add);
      return done();
    }
    case "license":
      await project.license(text("license"), text("holder"));
      return done();
    case "release":
      if (!project.isMod) return done(await project.release());
      follow(studio, project, () => project.releaseMod(text("version")));
      return done();
    case "store":
      return done(await store(studio, project, parts[3], parts[4] ?? "", body, text));
    case "publish": {
      const target = text("target");
      const version = text("version");
      // The page shows the exact destination and version, and sends them back as the confirmation.
      if (text("confirm") !== `${target}@${version}`) throw new core.StudioError("Confirm the destination and version first.");
      const published = await project.publish(target, version);
      studio.rememberItch(project.id, target);
      return done(published);
    }
  }
  return Response.json({ error: "No such address." }, { status: 404 });
}

/** Starts work that takes minutes. The page follows it through the project's state. */
function follow(studio: Studio, project: OpenProject, work: () => Promise<unknown>) {
  if (project.isBusy) throw new core.StudioError("The mod is being changed right now. Wait for that to finish, or stop it.");
  void studio.hold(project.id, work).catch((error) => {
    if (!(error instanceof core.StudioError)) console.error(error);
  });
}

/** A mod's pages on Modrinth and CurseForge. */
async function store(
  studio: Studio,
  project: OpenProject,
  name: string | undefined,
  action: string,
  body: Record<string, unknown>,
  text: (name: string) => string,
): Promise<object> {
  if (!isStore(name) || !project.isMod) throw new core.StudioError("No such address.");
  const options = studio.storeOptions(name);
  if (action === "look" && name === "modrinth") return project.lookAtModrinth(text("project"), options);
  if (action === "find" && name === "modrinth") {
    await project.findUpload(options);
    return {};
  }
  if (action !== "send") throw new core.StudioError("No such address.");
  const wanted = {
    project: text("project"),
    name: text("name"),
    confirm: text("confirm"),
    waitForMe: body.waitForMe !== false,
    disclosed: body.disclosed === true,
    again: body.again === true,
  };
  const sent = await project.sendMod(name, wanted, options);
  studio.rememberStore(
    project.id,
    name === "modrinth" ? { modrinth: wanted.project } : { curseforge: { id: wanted.project, name: wanted.name } },
  );
  return sent;
}

/** The game's store page. Work that opens a browser answers at once, and the screen follows it through the project's state. */
async function storePage(
  studio: Studio,
  project: OpenProject,
  action: string,
  body: Record<string, unknown>,
  text: (name: string) => string,
): Promise<object> {
  const { page } = project;
  const follow = (work: Promise<unknown>) => void work.catch((error) => console.error(error));
  const free = () => {
    if (project.isBusy) throw new core.StudioError("The game is being changed right now. Wait for that to finish, or stop it.");
  };
  const still = () => {
    if (project.isUsingPage) throw new core.StudioError("The store page is being used right now. Wait for that to finish.");
  };
  switch (action) {
    case "write": {
      free();
      const agent = await studio.checkAgent();
      if (!agent.ready) throw new core.StudioError(agent.reason);
      follow(project.writePage());
      return {};
    }
    case "edit":
      still();
      page.edit(body);
      return {};
    case "offer":
      still();
      page.answerOffer(text("field"), body.use === true);
      return {};
    case "pictures":
      free();
      follow(project.takePictures());
      return {};
    case "cover":
      await project.makeCover(text("picture"));
      return {};
    case "remove":
      still();
      page.remove(text("picture"));
      return {};
    case "compare": {
      free();
      const target = text("target");
      page.check(target, core.openProject(project.root).name);
      follow(
        project.comparePage(target).then(() => {
          if (page.state().compared) studio.rememberItch(project.id, target);
        }),
      );
      return {};
    }
    case "save": {
      free();
      // The screen names the project and sends back exactly what it showed.
      const confirmed = page.confirmed(text("confirm"), text("seen"), body.fields);
      follow(project.savePage(confirmed));
      return {};
    }
    case "dismiss":
      still();
      page.dismiss();
      return {};
    case "by-hand":
      page.writeByHand();
      return {};
  }
  throw new core.StudioError("No such address.");
}
