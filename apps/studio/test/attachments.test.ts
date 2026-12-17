import { afterEach, expect, test } from "bun:test";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildGame } from "@studio/agent-runner";
import { exportRelease, loadManifest } from "@studio/core";
import { playtest } from "@studio/playtest";
import { png, wav } from "../../../packages/core/test/samples.ts";
import { openStudio } from "./browser.ts";
import { studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});
async function fixture() {
  const made = await studioFixture();
  ends.push(made.clean, made.stop);
  return made;
}

/** A game whose first version is ready. */
async function ready(made: Awaited<ReturnType<typeof fixture>>) {
  made.agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await made.call("/api/projects", { description: "A fox collects glowing berries" })).json()) as { id: string };
  const project = await made.studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  return { id, project, root: project.root };
}

const attach = async (made: Awaited<ReturnType<typeof fixture>>, id: string, name: string, data: Uint8Array) => {
  const response = await fetch(`${made.server.url.split("#")[0]}api/projects/${id}/attach?${new URLSearchParams({ name })}`, {
    method: "POST",
    body: new Blob([data as Uint8Array<ArrayBuffer>]),
    headers: { "x-studio-token": made.server.token },
  });
  return { status: response.status, body: (await response.json()) as { id: string; name: string; error?: string } };
};

const said = async (project: Awaited<ReturnType<typeof ready>>["project"]) =>
  (await project.state()).messages.map((message) => message.text);

async function idle(project: Awaited<ReturnType<typeof ready>>["project"]) {
  for (let i = 0; i < 600 && (await project.state()).work; i++) await Bun.sleep(100);
}

test("attached files are checked, kept outside the game and named in the agent's prompt", async () => {
  const made = await fixture();
  const { id, project, root } = await ready(made);

  // Empty and oversized files are refused, and names are cleaned.
  expect((await attach(made, id, "empty.png", new Uint8Array())).status).toBe(400);
  expect((await attach(made, id, "big.png", new Uint8Array(25 * 1048576 + 1))).body.error).toContain("25 MB");
  const picture = await attach(made, id, "../../my shot?.png", png());
  expect(picture.status).toBe(200);
  expect(picture.body.id).toMatch(/^[a-z0-9]{12}-[A-Za-z0-9._-]+$/);
  expect(picture.body.id).not.toContain("/");
  expect(existsSync(join(root, ".studio", "attachments", picture.body.id))).toBe(true);

  // A download is only ever a file in the attachments folder.
  expect((await made.call(`/api/projects/${id}/attachment/${picture.body.id}`)).headers.get("content-type")).toBe(
    "application/octet-stream",
  );
  expect((await made.call(`/api/projects/${id}/attachment/..%2Fjobs.json`)).status).toBe(404);
  expect((await made.call(`/api/projects/${id}/attachment/nothing`)).status).toBe(404);

  // A missing file or too many files are refused before the change starts.
  const prompts = made.agent.prompts.length;
  const gone = await made.call(`/api/projects/${id}/ask`, { text: "Look", files: [{ id: "abcdefghijkl-gone.png", name: "gone.png" }] });
  expect(gone.status).toBe(400);
  expect(((await gone.json()) as { error: string }).error).toContain("gone.png");
  const many = Array.from({ length: 11 }, () => picture.body);
  expect((await made.call(`/api/projects/${id}/ask`, { text: "Look", files: many })).status).toBe(400);
  expect(made.agent.prompts.length).toBe(prompts);

  // Files alone are a message, and the agent is told where they are.
  const sound = await attach(made, id, "hop.wav", wav(1));
  expect((await made.call(`/api/projects/${id}/ask`, { text: "", files: [picture.body, sound.body] })).status).toBe(200);
  await idle(project);
  const prompt = made.agent.prompts.at(-1)!;
  expect(prompt).toContain(`.studio/attachments/${picture.body.id}`);
  expect(prompt).toContain(`.studio/attachments/${sound.body.id}`);
  const message = (await project.state()).messages.find((one) => one.files?.length);
  expect(message?.from).toBe("user");
  expect(message?.files?.map((file) => file.id)).toEqual([picture.body.id, sound.body.id]);

  // A release never carries what was attached.
  const target = join(root, "release");
  await exportRelease(root, target, { build: buildGame, playtest: (folder) => playtest(folder) });
  const shipped = readdirSync(target, { recursive: true }).map(String);
  expect(shipped.some((path) => path.includes("attachments") || path.includes(picture.body.id))).toBe(false);
}, 240000);

test("the agent asks for new versions of assets, and requests it can't make are reported", async () => {
  const made = await fixture();
  const { provider, studio, agent } = made;
  provider.steps = 1;
  const { id, project, root } = await ready(made);
  await studio.setHost({ address: "http://127.0.0.1:7860" });
  const picture = await attach(made, id, "scarf.png", png());
  const tune = await attach(made, id, "tune.wav", wav(1));

  // A new asset is made first, so hero has a version to redo.
  await project.generate(["hero"]);
  for (let i = 0; i < 300 && !loadManifest(root).assets.find((one) => one.id === "hero")!.current; i++) await Bun.sleep(100);

  // Auto-make: a good request starts a job with its reference; the others are reported with the reason.
  agent.next = ({ root }) =>
    writeFileSync(
      join(root, "assets/redo.json"),
      JSON.stringify([
        { id: "dragon", note: "bigger" },
        { id: "hero", note: "slower", references: [`.studio/attachments/${tune.body.id}`] },
        { id: "hero", note: "slower", references: ["assets/files/hero.png"] },
        {
          id: "hero",
          note: "add the red scarf from the picture",
          description: "A brave fox with a red scarf, side view",
          references: [`.studio/attachments/${picture.body.id}`],
        },
      ]),
    );
  await idle(project);
  await project.ask("Give the fox the scarf in my picture", [picture.body]);
  await idle(project);
  const lines = (await said(project)).join("\n");
  expect(lines).toContain("there is no asset called dragon");
  expect(lines).toContain(`.studio/attachments/${tune.body.id} is not a picture the user attached`);
  expect(lines).toContain("assets/files/hero.png is not a picture the user attached");
  expect(lines).toContain("Making a new version of hero");
  expect(existsSync(join(root, "assets/redo.json"))).toBe(false);
  expect(loadManifest(root).assets.find((one) => one.id === "hero")!.description).toBe("A brave fox with a red scarf, side view");
  const sent = (text: string) => [...provider.jobs.values()].find((job) => job.request.prompt.includes(text))?.request;
  for (let i = 0; i < 300 && !sent("red scarf"); i++) await Bun.sleep(100);
  const request = sent("red scarf")!;
  expect(request.prompt).toContain("add the red scarf");
  expect(request.media?.map((one) => one.title)).toContain("reference 1");

  // An asset already being made is not asked for twice.
  for (let i = 0; i < 300 && project.assets.active.length; i++) await Bun.sleep(100);
  provider.steps = 1000;
  await project.generate(["hero"]);
  agent.next = ({ root }) => writeFileSync(join(root, "assets/redo.json"), JSON.stringify([{ id: "hero", note: "again" }]));
  await idle(project);
  await project.ask("And again");
  await idle(project);
  expect((await said(project)).at(-1)).toContain("hero is already being made");
  for (const job of project.assets.active) await project.assets.cancel(job.id);
  provider.steps = 1;
  for (let i = 0; i < 300 && project.assets.active.length; i++) await Bun.sleep(100);

  // Ask first: the request waits on the Assets tab, and approving it uses its note and reference.
  await studio.setLimits({ askBeforeMaking: true });
  const before = provider.submits;
  agent.next = ({ root }) =>
    writeFileSync(
      join(root, "assets/redo.json"),
      JSON.stringify([{ id: "hero", note: "a blue scarf instead", references: [`.studio/attachments/${picture.body.id}`] }]),
    );
  await idle(project);
  await project.ask("Make the scarf blue");
  await idle(project);
  expect(provider.submits).toBe(before);
  const waiting = (await project.state()).assets.find((one) => one.id === "hero")!;
  expect(waiting.proposal).toMatchObject({ note: "a blue scarf instead", references: [picture.body.id] });
  await made.call(`/api/projects/${id}/generate`, { ids: ["hero"] });
  for (let i = 0; i < 300 && !sent("a blue scarf instead"); i++) await Bun.sleep(100);
  const approved = sent("a blue scarf instead")!;
  expect(approved.prompt).toContain("a blue scarf instead");
  expect(approved.media?.map((one) => one.title)).toContain("reference 1");
  expect((await project.state()).assets.find((one) => one.id === "hero")!.proposal).toBeNull();
}, 240000);

test("pasted and dropped files go with a message, and the agent's redo request uses the picture", async () => {
  const made = await fixture();
  const { server, agent, provider, studio } = made;
  provider.steps = 1;
  const { project, root } = await ready(made);
  await studio.setHost({ address: "http://127.0.0.1:7860" });
  await project.generate(["hero"]);
  for (let i = 0; i < 300 && !loadManifest(root).assets.find((one) => one.id === "hero")!.current; i++) await Bun.sleep(100);
  const versions = loadManifest(root).assets.find((one) => one.id === "hero")!.versions.length;

  const user = await openStudio(server.url);
  ends.push(() => user.page.close());
  await user.until("the game list", `document.querySelector('.games button')`);
  await user.page.evaluate(`document.querySelector('.games button').click()`);
  await user.until("the chat", `document.querySelector('.chat textarea')`);

  // A picture pasted into the box, and a sound dropped on the panel.
  const bytes = (data: Uint8Array) => JSON.stringify([...data]);
  await user.page.evaluate(`(() => {
    const files = new DataTransfer();
    files.items.add(new File([new Uint8Array(${bytes(png())})], "image.png", { type: "image/png" }));
    document.querySelector('.chat textarea').dispatchEvent(new ClipboardEvent("paste", { clipboardData: files, bubbles: true, cancelable: true }));
  })()`);
  await user.page.evaluate(`(() => {
    const files = new DataTransfer();
    files.items.add(new File([new Uint8Array(${bytes(wav(1))})], "hop.wav", { type: "audio/wav" }));
    const panel = document.querySelector('.chat');
    for (const kind of ["dragenter", "dragover", "drop"])
      panel.dispatchEvent(new DragEvent(kind, { dataTransfer: files, bubbles: true, cancelable: true }));
  })()`);
  await user.until(
    "two uploaded files",
    `document.querySelectorAll('[data-test=chip]').length === 2 && !document.querySelector('.chips .uploading')`,
  );

  agent.next = ({ root, prompt }) => {
    const picture = /\.studio\/attachments\/[a-z0-9]{12}-pasted-[^\s)]+\.png/.exec(prompt)![0];
    writeFileSync(join(root, "assets/redo.json"), JSON.stringify([{ id: "hero", note: "like my picture", references: [picture] }]));
  };
  await user.fill(".chat textarea", "Make the fox look like this, and use this hop");
  await user.click("Send", ".chat");
  await user.until(
    "the files in the message",
    `document.querySelector('.message.user [data-test=message-files] img') && document.querySelector('.message.user [data-test=message-files] audio')`,
    60,
  );
  expect(await user.page.evaluate<number>(`document.querySelectorAll('[data-test=chip]').length`)).toBe(0);
  const prompt = agent.prompts.at(-1)!;
  expect(prompt).toContain("Make the fox look like this");
  expect(prompt).toMatch(/\.studio\/attachments\/[a-z0-9]{12}-hop\.wav/);

  // The new version arrives with the picture as its reference, and passes its test.
  await user.see("Making a new version of hero", 60);
  for (let i = 0; i < 600 && loadManifest(root).assets.find((one) => one.id === "hero")!.versions.length === versions; i++)
    await Bun.sleep(100);
  const hero = loadManifest(root).assets.find((one) => one.id === "hero")!;
  expect(hero.versions.length).toBe(versions + 1);
  expect(hero.current).toBe(versions + 1);
  expect([...provider.jobs.values()].at(-1)!.request.media?.map((one) => one.title)).toContain("reference 1");
  expect(user.errors).toEqual([]);
}, 240000);
