/** Stand-ins for Modrinth and CurseForge on this computer. No test reaches the real ones. */
export class FakeStores {
  token = "test-token-1234";
  project: Record<string, unknown> = {
    id: "AABBCCDD",
    slug: "fox-whistle",
    title: "Fox Whistle",
    status: "unlisted",
    requested_status: null,
    project_type: "mod",
  };
  /** How the next uploads are answered. */
  answer: "ok" | "refuse" | "lose" | "break" | "slow" | "lose-before" = "ok";
  versions: { id: string; files: { hashes: { sha512: string } }[] }[] = [];
  uploads: { site: string; path: string; data: Record<string, unknown>; file: File; agent: string }[] = [];
  private server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (request) => this.fetch(request) });
  modrinth = `http://127.0.0.1:${this.server.port}/modrinth`;
  curseforge = `http://127.0.0.1:${this.server.port}/curseforge`;

  private async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    const [, site = "", ...rest] = pathname.split("/");
    const given = request.headers.get(site === "modrinth" ? "authorization" : "x-api-token");
    if (given !== this.token)
      return Response.json(
        site === "modrinth" ? { error: "unauthorized", description: "Bad token" } : { errorMessage: `Bad token ${given}` },
        { status: 401 },
      );
    if (request.method === "GET") {
      if (rest[0] !== "project" || ![this.project.id, this.project.slug].includes(rest[1])) return new Response("", { status: 404 });
      return Response.json(rest[2] === "version" ? this.versions : this.project);
    }
    const form = await request.formData();
    const file = form.get("file") as File;
    const data = JSON.parse(String(form.get(site === "modrinth" ? "data" : "metadata")));
    if (this.answer === "refuse")
      return Response.json(
        site === "modrinth"
          ? { error: "invalid_input", description: "Version exists already" }
          : { errorCode: 1018, errorMessage: "Invalid file" },
        {
          status: 400,
        },
      );
    if (this.answer === "break") return new Response("oops", { status: 502 });
    this.uploads.push({ site, path: pathname, data, file, agent: request.headers.get("user-agent") ?? "" });
    const sha512 = new Bun.CryptoHasher("sha512").update(await file.arrayBuffer()).digest("hex");
    this.versions.push({ id: "VERSION1", files: [{ hashes: { sha512 } }] });
    // The file arrived, and the answer never does.
    if (this.answer === "lose") await Bun.sleep(3000);
    if (this.answer === "slow") await Bun.sleep(300);
    return Response.json(site === "modrinth" ? { id: "VERSION1" } : { id: 4242 });
  }

  stop() {
    void this.server.stop(true);
  }
}
