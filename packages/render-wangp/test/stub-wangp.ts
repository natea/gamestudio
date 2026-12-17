import { HostUnreachable, JobNotFound, type RenderRequest } from "@studio/core";
import { FakeProvider } from "../../core/test/fake-provider.ts";

/** A WanGP web server with the bridge, speaking the same HTTP as the real ones. */
export function stubWanGP(options: { password?: string; health?: object | null } = {}) {
  const jobs = new FakeProvider();
  jobs.steps = 2;
  const state = { logins: 0, session: "", seenCookies: [] as string[] };
  const health =
    options.health === undefined
      ? { bridge: "0.1.0", wangp: "21.33", gpu: "Fake GPU", ready: true, reason: "", jobs: 0, deepy: "prime" }
      : options.health;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { pathname, searchParams, origin } = new URL(request.url);
      const said = request.headers.get("origin");
      if (request.method === "POST" && said !== null && said !== origin)
        return Response.json({ detail: "Cross-origin request rejected." }, { status: 403 });
      if (options.password && pathname === "/auth/login") {
        if (request.method === "GET")
          return new Response('<form method="post"><input type="hidden" name="csrf" value="token-1"><input name="password"></form>');
        const form = new URLSearchParams(await request.text());
        if (form.get("csrf") !== "token-1") return Response.json({ detail: "Cross-origin request rejected." }, { status: 403 });
        if (form.get("password") !== options.password) return new Response("Incorrect passphrase.", { status: 401 });
        state.logins++;
        state.session = `session-${state.logins}`;
        return new Response(null, { status: 303, headers: { location: "/", "set-cookie": `wangp=${state.session}; HttpOnly; Path=/` } });
      }
      if (options.password && request.headers.get("cookie") !== `wangp=${state.session}`)
        return Response.json({ detail: "Sign in to WanGP." }, { status: 401 });
      if (!health) return Response.json({ detail: "Not Found" }, { status: 404 });
      if (pathname === "/studio_bridge/health") return Response.json(health);
      const [, id = "", action, index] = /^\/studio_bridge\/jobs(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(pathname) ?? [];
      try {
        if (request.method === "POST") {
          if (!request.headers.get("content-type")?.startsWith("application/json"))
            return Response.json({ detail: "Send JSON." }, { status: 415 });
          return Response.json(action === "cancel" ? await jobs.cancel(id) : await jobs.submit((await request.json()) as RenderRequest));
        }
        if (action === "files")
          return Number(index) === 0
            ? new Response(Buffer.from(await jobs.download(id)))
            : Response.json({ detail: "No such file." }, { status: 404 });
        return Response.json(await jobs.events(id, Number(searchParams.get("after"))));
      } catch (error) {
        if (error instanceof JobNotFound) return Response.json({ detail: "No such job." }, { status: 404 });
        if (error instanceof HostUnreachable) return new Response("", { status: 502 });
        throw error;
      }
    },
  });
  return {
    address: `http://127.0.0.1:${server.port}`,
    jobs,
    state,
    restart: () => (state.session = "gone"),
    stop: () => server.stop(true),
  };
}
