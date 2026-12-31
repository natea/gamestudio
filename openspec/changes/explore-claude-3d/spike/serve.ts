// bun serve.ts, then open http://localhost:8766/
const THREE_DIR = "/Users/backlit/Games/make-a-3d-first-person-game/node_modules/three";
const HF = `${import.meta.dir}/../../explore-higgsfield-assets/spike/3d`;
Bun.serve({ port: 8766, async fetch(req) {
  const p = decodeURIComponent(new URL(req.url).pathname);
  if (p.includes("..")) return new Response("no", { status: 400 });
  if (p.startsWith("/three/")) return new Response(Bun.file(THREE_DIR + p.slice(6)));
  const own = Bun.file(import.meta.dir + (p === "/" ? "/viewer.html" : p));
  return new Response((await own.exists()) ? own : Bun.file(HF + p));
} });
console.log("http://localhost:8766/");
