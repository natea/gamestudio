import { afterEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openStudio } from "./browser.ts";
import { edit, studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});
async function fixture(options?: Parameters<typeof studioFixture>[0]) {
  const made = await studioFixture(options);
  ends.push(made.clean, made.stop);
  return made;
}
function modelServer() {
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request) =>
      request.headers.get("authorization") === "Bearer right"
        ? Response.json({ data: [{ id: "qwen4-35b-a3b", max_model_len: 1048576 }] })
        : new Response("", { status: 401 }),
  });
  ends.push(() => server.stop(true));
  return `http://127.0.0.1:${server.port}`;
}

test("each agent keeps its own model, and the server's key stays in the keychain", async () => {
  const made = await fixture();
  const { studio, home } = made;
  const address = modelServer();
  await studio.setModel({ agent: "claude", model: "sonnet" });
  // With one model on the server, its name can be left out.
  await studio.setModel({ agent: "opencode", model: "", address, key: "right" });
  expect(home.load().models).toMatchObject({
    claude: { model: "sonnet" },
    opencode: { model: "qwen4-35b-a3b", server: { address: `${address}/v1` } },
  });
  expect(readFileSync(join(home.folder, "settings.json"), "utf8")).not.toContain("right");
  const shown = studio.state().agents.find((one) => one.id === "opencode")!.model;
  expect(shown.server).toMatchObject({ hasKey: true });
  expect(JSON.stringify(studio.state())).not.toContain('"right"');

  await studio.setModel({ agent: "opencode", model: "" });
  expect(home.load().models?.opencode).toBeUndefined();
  expect(studio.state().agents.find((one) => one.id === "opencode")!.model).toMatchObject({ name: "", server: null });
});

test("choices that can't work are refused", async () => {
  const { studio } = await fixture();
  const address = modelServer();
  const set = (input: object) => studio.setModel({ agent: "opencode", model: "x", ...input });
  expect(set({ model: "--auto" })).rejects.toThrow("dash");
  expect(set({ agent: "claude", address })).rejects.toThrow("OpenCode can");
  expect(set({ address: "http://example.com/v1" })).rejects.toThrow("HTTPS");
  expect(set({ address: "http://100.64.0.9:30000" })).rejects.toThrow("trust");
  expect(set({ model: "", address })).rejects.toThrow("asks for a key");
  expect(set({ address, context: 10 })).rejects.toThrow("65536");
});

test("in the browser: name a model, and moving to another server starts a new conversation", async () => {
  const made = await fixture();
  made.agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await made.call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await made.studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);

  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("Settings and about");
  await user.until("the model form", `document.querySelector('[data-test=model-name]')`);
  await user.fill("[data-test=model-name]", "sonnet");
  await user.click("Save model");
  for (let i = 0; i < 50 && !made.home.load().models?.claude; i++) await Bun.sleep(100);
  expect(made.home.load().models?.claude).toMatchObject({ model: "sonnet" });
  expect(user.errors).toEqual([]);

  made.agent.next = ({ root }) => edit(root, "src/main.ts", (text) => `${text}\n// one\n`);
  await project.ask("Faster");
  expect(made.agent.sessions.at(-1)).toBe("claude-session");
  made.studio.settings.models = { claude: { model: "m", server: { address: "http://127.0.0.1:1/v1", networkIsPrivate: false } } };
  await project.ask("Slower");
  expect(made.agent.sessions.at(-1)).toBeUndefined();
  expect((await project.state()).messages.map((one) => one.text).join()).toContain("Claude Code continues with another model");
}, 60000);

test("in the browser: choose a model from the agent's own list, type another, and go back to the default", async () => {
  const made = await fixture();
  made.agent.offers = [
    { name: "opus", label: "Opus 5.6", about: "For complex work", isDefault: true },
    { name: "haiku", label: "Haiku 5.5", about: "Fastest for quick answers" },
  ];
  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  const saved = () => made.home.load().models?.claude?.model;
  const savedAs = async (name?: string) => {
    for (let i = 0; i < 50 && saved() !== name; i++) await Bun.sleep(100);
    expect(saved()).toBe(name);
  };
  const shows = (value: string) =>
    user.until(`the menu at "${value}"`, `document.querySelector('[data-test=model-menu]')?.value === ${JSON.stringify(value)}`);
  await user.click("Settings and about");
  await shows("");
  const menu = await user.page.evaluate<string[]>(
    "[...document.querySelectorAll('[data-test=model-menu] option')].map((one) => one.innerText)",
  );
  expect(menu).toEqual([
    "Claude Code's own default (now Opus 5.6)",
    "Opus 5.6: For complex work",
    "Haiku 5.5: Fastest for quick answers",
    "Other: type a name",
  ]);

  await user.fill("[data-test=model-menu]", "haiku");
  await user.click("Save model");
  await savedAs("haiku");
  await shows("haiku");

  await user.fill("[data-test=model-menu]", "type a name");
  await user.fill("[data-test=model-name]", "claude-opus-4-8");
  await user.click("Save model");
  await savedAs("claude-opus-4-8");
  // A name that isn't in the list is still shown.
  await shows("type a name");
  await user.until("the typed name", `document.querySelector('[data-test=model-name]')?.value === "claude-opus-4-8"`);

  await user.fill("[data-test=model-menu]", "");
  await user.click("Save model");
  await savedAs(undefined);

  // Too many for a menu: a field that searches them. Check again asks for the list anew.
  made.agent.offers = Array.from({ length: 300 }, (_, i) => ({ name: `maker/model-${i}`, label: `maker/model-${i}` }));
  await user.click("Check again");
  await user.see("Type to search 300 models.");
  expect(await user.page.evaluate("document.querySelector('[data-test=model-name]').list.options.length")).toBe(300);
  expect(user.errors).toEqual([]);
}, 60000);
