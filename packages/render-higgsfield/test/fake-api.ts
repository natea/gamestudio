import { deflateSync } from "node:zlib";

export const KEY = "test-id:test-secret-value";

/** A solid red square in the middle of a slightly uneven white picture, without an alpha channel. */
export function square(size = 100): Uint8Array {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const inside = x >= 30 && x < 70 && y >= 30 && y < 70;
      raw.set(inside ? [200, 20, 20] : [250 + (x % 5), 252, 255], y * (size * 3 + 1) + 1 + x * 3);
    }
  const chunk = (kind: string, body: Buffer) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    out.write(kind, 4, "latin1");
    body.copy(out, 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new Uint8Array(Buffer.concat([signature, chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

/** The Higgsfield API in memory, as docs.higgsfield.ai describes it. Requests finish after `steps` looks. */
export function fakeApi(file: () => Uint8Array = () => square()) {
  const requests = new Map<string, { id: string; body: Record<string, unknown>; looks: number; canceled: boolean }>();
  const state = {
    requests,
    submits: 0,
    steps: 2,
    finish: "completed",
    /** Answer the next submission with this instead. */
    refuse: null as Response | null,
    /** Take the next submission, then answer with a server error. */
    loseNextAnswer: false,
    started: false,
    /** Whether the file server was sent the key. */
    keyAtFiles: false,
    url: "",
    stop: () => {},
  };
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { pathname, origin } = new URL(request.url);
      if (pathname === "/files/made.png") {
        state.keyAtFiles ||= request.headers.has("authorization");
        return new Response(new Uint8Array(file()));
      }
      if (request.headers.get("authorization") !== `Key ${KEY}`) return Response.json({ detail: "Invalid credentials" }, { status: 401 });
      if (pathname === "/estimate/z-image/turbo") return Response.json({ usd: "0.010" });
      if (pathname === "/z-image/turbo") {
        state.submits++;
        if (state.refuse) {
          const answer = state.refuse;
          state.refuse = null;
          return answer;
        }
        const name = request.headers.get("idempotency-key")!;
        if (!requests.has(name))
          requests.set(name, {
            id: crypto.randomUUID(),
            body: (await request.json()) as Record<string, unknown>,
            looks: 0,
            canceled: false,
          });
        if (state.loseNextAnswer) {
          state.loseNextAnswer = false;
          return new Response("oops", { status: 502 });
        }
        return Response.json({ status: "queued", request_id: requests.get(name)!.id });
      }
      const [, , id, action] = pathname.split("/");
      const found = [...requests.values()].find((one) => one.id === id);
      if (!found) return Response.json({ detail: "Not found" }, { status: 404 });
      if (action === "cancel") {
        if (state.started) return Response.json({ detail: "Already started" }, { status: 400 });
        found.canceled = true;
        return new Response(null, { status: 202 });
      }
      if (++found.looks < state.steps) return Response.json({ status: "in_progress", request_id: id });
      return Response.json({
        status: state.finish,
        request_id: id,
        ...(state.finish === "completed" ? { images: [{ url: `${origin}/files/made.png` }] } : {}),
      });
    },
  });
  state.url = `http://127.0.0.1:${server.port}`;
  state.stop = () => void server.stop(true);
  return state;
}
