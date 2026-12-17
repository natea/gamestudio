import { randomBytes, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import * as core from "@studio/core";
import type { Attachment } from "./project.ts";
import type { Studio } from "./studio.ts";

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Game Studio</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/app.css"></head><body><div id="app"></div><script type="module" src="/app.js"></script></body></html>`;

/** Serves the studio's own page and its API, to this computer only. */
export function serveStudio(studio: Studio, ui: string, options: { port?: number } = {}) {
  const token = randomBytes(24).toString("base64url");
  const allowed = (request: Request) => {
    const given = Buffer.from(request.headers.get("x-studio-token") ?? "");
    const wanted = Buffer.from(token);
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  };

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: options.port ?? 0,
    maxRequestBodySize: 64 * 1048576,
    idleTimeout: 240,
    async fetch(request) {
      const url = new URL(request.url);
      const port = server.port;
      const host = request.headers.get("host");
      // Any other name for this address means a web page is trying to reach the studio through its own domain.
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return new Response("Wrong address.", { status: 403 });
      const origin = request.headers.get("origin");
      if (origin !== null && origin !== `http://${host}`) return new Response("Not allowed.", { status: 403 });
      if (!url.pathname.startsWith("/api/")) return page(url.pathname, ui);
      if (!allowed(request)) return Response.json({ error: "Open the studio from its own link." }, { status: 401 });
      try {
        return await api(studio, request, url);
      } catch (error) {
        if (error instanceof core.StudioError) return Response.json({ error: error.message }, { status: 400 });
        console.error(error);
        return Response.json({ error: "Something went wrong in the studio. The terminal it runs in has the details." }, { status: 500 });
      }
    },
  });
  return { port: server.port!, token, url: `http://127.0.0.1:${server.port}/#${token}`, stop: () => server.stop(true) };
}

function page(pathname: string, ui: string) {
  const headers = {
    "content-security-policy":
      "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src blob:; connect-src 'self' blob:; frame-src http://127.0.0.1:*; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  };
  if (pathname === "/") return new Response(PAGE, { headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
  if (pathname === "/app.js" || pathname === "/app.css") return new Response(Bun.file(join(ui, pathname)), { headers });
  return new Response("Not found.", { status: 404, headers });
}

async function api(studio: Studio, request: Request, url: URL): Promise<Response> {
  const parts = url.pathname.slice(5).split("/").map(decodeURIComponent);
  const done = (value: unknown = {}) => Response.json(value);
  const get = request.method === "GET";
  if (!get && request.method !== "POST") return Response.json({ error: "Not allowed." }, { status: 405 });
  const upload = parts[2] === "upload" || parts[2] === "attach";
  const body = get || upload ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
  const text = (name: string) => String(body[name] ?? "").trim();

  if (parts[0] === "state" && get) return done(studio.state());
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
  if (parts[0] === "limits" && !get) {
    studio.setLimits(body);
    return done();
  }
  if (parts[0] !== "projects") return Response.json({ error: "No such address." }, { status: 404 });
  if (!parts[1] && !get) {
    const engine = text("engine");
    if (engine && !Object.hasOwn(core.ENGINES, engine)) throw new core.StudioError("Choose Phaser or three.js.");
    const project = await studio.create({
      description: text("description"),
      name: text("name") || undefined,
      engine: (engine as core.Engine) || undefined,
      intent: core.parseIntent(body.intent),
    });
    return done({ id: project.id });
  }

  const project = await studio.project(parts[1] ?? "");
  const action = parts[2];
  if (get) {
    if (!action) return done(await project.state());
    const path =
      action === "file"
        ? project.file(parts[3]!, Number(parts[4]))
        : action === "kept"
          ? project.keptFile(parts[3]!)
          : action === "attachment"
            ? project.attachment(parts[3]!)
            : null;
    // Never shown as a page, whatever the file contains.
    return path
      ? new Response(Bun.file(path), { headers: { "content-type": "application/octet-stream" } })
      : Response.json({ error: "No such file." }, { status: 404 });
  }
  const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
  switch (action) {
    case "ask": {
      // Checked here, so a missing file is reported to the page instead of the terminal.
      const files = project.attachments(Array.isArray(body.files) ? (body.files as Attachment[]) : []);
      if (!text("text") && !files.length) throw new core.StudioError("Write what you want to change.");
      // The answer can take many minutes, so the page follows it through the project's state.
      void project.ask(text("text"), files).catch((error) => console.error(error));
      return done();
    }
    case "attach":
      return done(project.attach(url.searchParams.get("name") ?? "file", await request.bytes()));
    case "stop":
      project.stop();
      return done();
    case "restore":
      await project.restore(text("checkpoint"));
      return done();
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
        const limits = { ...current?.limits, ...(body.limits as object) };
        core.planAssets(project.root, [{ id: text("id"), type, purpose: text("purpose"), description: text("description"), limits }]);
      });
      return done();
    case "remove":
      await project.edit(`Removed ${text("id")}`, () => core.removeAsset(project.root, text("id")));
      return done();
    case "generate":
      project.generate(ids, text("note"), Array.isArray(body.references) ? body.references.map(String) : []);
      return done();
    case "cancel":
      await project.assets.cancel(text("job"));
      return done();
    case "use":
      await project.swap(`Changed the version of ${text("id")}`, () => core.useVersion(project.root, text("id"), Number(body.version)));
      return done();
    case "upload": {
      const id = url.searchParams.get("id") ?? "";
      const license = url.searchParams.get("license")?.trim();
      if (!license) throw new core.StudioError("Say what license the file has, or that you made it.");
      const data = await request.bytes();
      const originalName = (url.searchParams.get("name") ?? "file").slice(0, 200);
      await project.swap(`Added your own file for ${id}`, () =>
        core.addVersion(project.root, id, data, {
          source: "user",
          date: new Date().toISOString(),
          models: [],
          steps: [],
          license,
          originalName,
        }),
      );
      return done();
    }
    case "release":
      return done(await project.release());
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
